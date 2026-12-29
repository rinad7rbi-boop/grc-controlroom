import { createStore } from "./state/store.js";
import { readPersistedState, writePersistedState } from "./state/persistence.js";
import { migrateState, UnsupportedSchemaVersionError } from "./state/migrations.js";
import { loadRegulatoryFrameworks } from "./modules/regulatory.js";

let TODAY = "2026-11-15";
const STORAGE_KEY = "grc_controlroom_sim_v3";
const SCHEMA_VERSION = 3;
const PRIORITY_WEIGHT = { High: 2, Medium: 1 };
const VALID_STATUS = new Set(["unassessed", "implemented", "partial", "not", "na"]);
const VALID_EV = new Set(["pending", "acceptable", "defective"]);

/* Bilingual helper */
const bi = (ar, en) => ({ ar, en });
const t = obj => (typeof obj === "string" ? obj : obj?.[state.lang] ?? obj?.ar ?? obj?.en ?? "");
const ltr = s => `<span class="ltr-token" dir="ltr">${esc(s)}</span>`;
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmtSAR = n => new Intl.NumberFormat("en-SA-u-nu-latn", { style: "currency", currency: "SAR", maximumFractionDigits: 0 }).format(Number.isFinite(n) ? n : 0);
const fmtNum = n => new Intl.NumberFormat("en-SA-u-nu-latn", { maximumFractionDigits: 1 }).format(Number.isFinite(n) ? n : 0);
const daysBetween = (a, b) => Math.round((new Date(b + "T00:00:00Z") - new Date(a + "T00:00:00Z")) / 86400000);
const clamp = (v, min, max) => { const n = Number(v); if (!Number.isFinite(n)) return min; return max === undefined ? Math.max(min, n) : Math.min(max, Math.max(min, n)); };
const riskLvl = sc => sc >= 16 ? "Critical" : sc >= 10 ? "High" : sc >= 5 ? "Medium" : sc >= 1 ? "Low" : "Unscored";
const lvlBadge = l => ({ Critical: "red", High: "amber", Medium: "blue", Low: "green" }[l] || "slate");
const lvlText = l => ({
  Critical: t(bi("حرج", "Critical")),
  High: t(bi("مرتفع", "High")),
  Medium: t(bi("متوسط", "Medium")),
  Low: t(bi("منخفض", "Low")),
  Unscored: t(bi("غير مقيم", "Unscored"))
}[l] || l);

/* ===================== NAVIGATION & UI STRINGS ===================== */
const UI = {
  brandTitle: bi("تدريب بوكس", "TadreebBox"),
  brandSub: bi("منصة GRC والجاهزية", "GRC & Assurance Platform"),
  dateLbl: bi("تاريخ اليوم:", "Today:"),
  roleLbl: bi("محلل GRC", "GRC Analyst"),
  searchPh: bi("ابحث برقم السجل: AST-، RSK-، DOC-، EV-، V-، INC-، WP- أو رمز ضابط...", "Search ID: AST-, RSK-, DOC-, EV-, V-, INC-, WP-, or control code..."),
  importBtn: bi("استيراد JSON", "Import JSON"),
  exportBtn: bi("تصدير JSON", "Export JSON"),
  resetBtn: bi("إعادة ضبط", "Reset Demo"),
  close: bi("إغلاق", "Close"),
  done: bi("تم", "Done"),
  cancel: bi("إلغاء", "Cancel"),
  confirmReset: bi("إعادة ضبط الكل", "Reset Everything"),
  simBanner: bi(
    "<strong>بيئة تدريبية</strong> — جميع الأسماء والبيانات وهمية. أمثلة الضوابط القديمة توضيحية فقط، وليست نصوصاً تنظيمية رسمية أو قرار انطباق أو شهادة امتثال.",
    "<strong>SIMULATION ENVIRONMENT</strong> — All names and data are fictional. The legacy control examples are illustrative only—not official regulatory text, an applicability decision, or compliance certification."
  ),
  returnBanner: bi("تتصفح الآن سجلاً مرجعياً لـ <strong>التقييم النهائي</strong>.", "Inspecting a cross-reference for <strong>Final Assessment</strong>."),
  returnBtn: bi("← العودة إلى التقييم النهائي", "← Return to Final Assessment"),
  noHits: bi("لا توجد سجلات مطابقة", "No matching records")
};

const NAV_GROUPS = [
  { label: bi("مساحة العمل", "WORKSPACE"), items: [
    { id: "missions", label: bi("المهام", "Missions"), badge: () => `${state.missionsDone.length}/14` },
    { id: "dashboard", label: bi("لوحة المعلومات", "Dashboard") }
  ]},
  { label: bi("المخاطر والأصول", "RISK & ASSETS"), items: [
    { id: "assets", label: bi("الأصول", "Assets"), badge: () => SEED_ASSETS.length },
    { id: "risks", label: bi("المخاطر", "Risks"), badge: () => SEED_RISKS.length + SEED_PENDING.length }
  ]},
  { label: bi("الحوكمة والامتثال", "GOVERNANCE & COMPLIANCE"), items: [
    { id: "governance", label: bi("الحوكمة", "Governance") },
    { id: "documents", label: bi("الوثائق", "Documents"), badge: () => SEED_DOCS.length },
    { id: "regulatory", label: bi("المكتبة التنظيمية", "Regulatory Library"), badge: () => 4 },
    { id: "obligations", label: bi("الالتزامات", "Obligations"), badge: () => SEED_OBLIGATIONS.length },
    { id: "controls", label: bi("الضوابط", "Controls"), badge: () => SEED_CONTROLS.length }
  ]},
  { label: bi("الضمان", "ASSURANCE"), items: [
    { id: "evidence", label: bi("الأدلة", "Evidence"), badge: () => SEED_EVIDENCE.length },
    { id: "sama", label: bi("ساما", "SAMA") },
    { id: "privacy", label: bi("الخصوصية", "Privacy"), badge: () => SEED_ROPA.length },
    { id: "audit", label: bi("التدقيق", "Audit"), badge: () => "3 WP" },
    { id: "vendors", label: bi("الموردين", "Vendors"), badge: () => SEED_VENDORS.length },
    { id: "continuity", label: bi("الاستمرارية", "Continuity"), badge: () => SEED_BIA.length }
  ]},
  { label: bi("التقييم", "ASSESSMENT"), items: [
    { id: "final", label: bi("التقييم النهائي", "Final Assessment"), badge: () => "11" }
  ]}
];

/* ===================== SEED DATA (ALEZZ TRAINING COMPANY) ===================== */
const SEED_MISSIONS = [
  { n: 1, mod: "controls", sub: "library", title: bi("جولة في منصة تدريب بوكس", "Platform Walkthrough"),
    brief: bi("أول يوم لك في فريق الحوكمة والمخاطر والامتثال في شركة العز للتدريب. سارة العمري تريدك أن تتنقل بين أمثلة الضوابط والمخاطر والأصول.", "Your first day on AlEzz Training Company's GRC team. Sarah Al-Omari wants you to navigate demo controls, risks, and assets."),
    steps: [bi("افتح «الضوابط ← مكتبة أمثلة الضوابط التدريبية» وابحث عن 2-12-3-5.", "Open Controls → Illustrative Controls Library and search for 2-12-3-5."), bi("افتح «المخاطر ← سجل المخاطر» وفلتر الحالة على «مقبولة».", "Open Risks → Risk Register and filter Accepted."), bi("افتح «الأصول» وتفقد تصنيف AST-001.", "Open Assets and inspect AST-001 classification.")],
    done: bi("القدرة على الوصول إلى الضابط والمخاطرة والأصل بنفسك.", "You can independently locate the control, risk, and asset.") },
  { n: 2, mod: "assets", sub: "", title: bi("راجع سجل الأصول", "Audit Asset Inventory"),
    brief: bi("قبل دورة المخاطر السنوية، تأكد أن كل أصل له مالك وأن الأهمية تساوي أعلى قيمة من C وI وA.", "Before the annual risk cycle, verify every asset has an owner and criticality equals max(C, I, A)."),
    steps: [bi("اقرأ أعمدة المالك والأمين والتصنيف وقيم CIA.", "Review Owner, Custodian, Classification, and CIA columns."), bi("حدد الأصل الذي خانة المالك فيه فارغة (AST-005).", "Find the asset with an empty Owner field (AST-005)."), bi("حدد الأصل الذي أهميته المسجلة أقل من max(C,I,A) (AST-007).", "Find the asset with recorded criticality < max(C,I,A) (AST-007).")],
    done: bi("اكتشاف AST-005 (بدون مالك) وAST-007 (أهمية خاطئة).", "Identified AST-005 (unowned) and AST-007 (mismatch).") },
  { n: 3, mod: "governance", sub: "org", title: bi("راجع هيكل الحوكمة", "Review Governance Structure"),
    brief: bi("راجع الهيكل التنظيمي واللجنة الإشرافية ومصفوفة RACI وفصل المهام مقابل متطلبات الاستقلالية 1-2.", "Check org chart, committee charter, RACI, and SoD rules against independence theme 1-2."),
    steps: [bi("في الهيكل التنظيمي: تحقق لمين ترفع إدارة الأمن السيبراني.", "In Org Chart, verify who Cybersecurity reports to."), bi("في اللجنة الإشرافية: قارن الأعضاء الدائمين بالمدعوين.", "In Steering Committee, review permanent vs invited members."), bi("في RACI: اكتشف النشاط ذي المحاسِبَيْن (A) والنشاط بلا (A) ومخالفة التدقيق.", "In RACI, spot double-A, zero-A, and audit-independence flaw."), bi("في فصل المهام: حدد المستخدم الذي يجمع بين صلاحيتين متعارضتين.", "In SoD, identify the user holding conflicting roles.")],
    done: bi("تحديد مخالفة الاستقلالية، وأخطاء RACI، وتعارض الصلاحيات.", "Spotted reporting-line conflict, RACI flaws, and SoD violation.") },
  { n: 4, mod: "documents", sub: "library", title: bi("راجع مكتبة السياسات والاستثناءات", "Audit Policy Library & Exceptions"),
    brief: bi("اللجنة طلبت مراجعة حالة الوثائق ومقارنة التواريخ بتاريخ المحاكاة الظاهر في الشريط العلوي.", "The committee requested a policy library health check against the simulation date shown in the header."),
    steps: [bi("قارن تاريخ المراجعة القادمة بتاريخ المحاكاة الظاهر في الشريط العلوي.", "Compare Next Review Date to the simulation date shown in the header."), bi("تحقق أن السياسات معتمدة من الرئيس التنفيذي (د. طارق المنصور).", "Verify policies are approved by the CEO."), bi("اقرأ نصوص الوثائق لاكتشاف الوثيقة المصنفة خطأ والبند الناقص في DOC-02.", "Read document excerpts for misclassification and missing clause in DOC-02."), bi("افتح الاستثناءات وحدد الاستثناء المنتهي وما زال سارياً.", "Check Exceptions for an expired Active exception.")],
    done: bi("تحديد الوثيقة المتأخرة، والمعتمدة من غير صاحب الصلاحية، والمصنفة خطأ، والاستثناء المنتهي.", "Found overdue doc, wrong approver, misclassified doc, missing clause, and expired exception.") },
  { n: 5, mod: "risks", sub: "pending", title: bi("قيّم المخاطر الجديدة (6 مخاطر)", "Evaluate 6 Pending Risks"),
    brief: bi("ست مخاطر جديدة (RSK-101 إلى RSK-106) بانتظار التقييم باستخدام معايير العز.", "Six new risks (RSK-101 to RSK-106) await Likelihood and Impact scoring."),
    steps: [bi("اقرأ معايير الاحتمالية والأثر بأبعاده الخمسة.", "Review Likelihood and 5-dimension Impact criteria."), bi("اختر الاحتمالية والأثر لكل مخاطرة من الست.", "Select Likelihood and Impact for all 6 pending risks."), bi("تحقق من صحة الدرجة (L×I) والمستوى.", "Verify your score (L×I) and Risk Level.")],
    done: bi("تقييم جميع المخاطر الست بدرجات ومستويات صحيحة.", "All 6 pending risks accurately scored.") },
  { n: 6, mod: "risks", sub: "register", title: bi("عالج المخاطر واحسب ALE", "Treat Risks & Compute ALE"),
    brief: bi("راجع الخطر المتبقي في RSK-012، وقرارات القبول، والخطط المتأخرة، ومؤشرات KRIs، والتحليل الكمي.", "Review RSK-012 residual risk, risk acceptance authority, overdue plans, KRIs, and ALE."),
    steps: [bi("احسب الخطر المتبقي المتوقع لـ RSK-012.", "Verify planned residual score for RSK-012."), bi("فلتر «مقبولة» واكتشف القبول المخالف لشهية المخاطر.", "Filter Accepted and catch the unauthorized risk acceptance."), bi("حدد خطة المعالجة المتأخرة حسب تاريخ المحاكاة ومؤشرات KRIs المتجاوزة.", "Spot the overdue plan against the simulation date and breaching KRIs."), bi("شغّل حاسبة التحليل الكمي ALE.", "Run the quantitative ALE calculator.")],
    done: bi("تحديد الخطر المتبقي، والقبول المخالف، والخطة المتأخرة، ونتائج ALE.", "Identified residual risk, authority breach, overdue plan, and ALE.") },
  { n: 7, mod: "obligations", sub: "register", title: bi("راجع سجل الالتزامات", "Review Obligations Register"),
    brief: bi("راجع سجل الانطباق الأولي، ولا تفترض انطباق أي إطار دون دليل على نطاقه.", "Review the initial applicability register; do not assume a framework applies without scope evidence."),
    steps: [bi("اقرأ كل سطر: الجهة والكيان والحالة والسبب.", "Inspect Entity, Status, and Justification on each row."), bi("حدد الحالات التي لا تزال بحاجة إلى أدلة لتأكيد الانطباق.", "Identify statuses that still need evidence before applicability can be confirmed."), bi("لاحظ أن الربط بين الأطر مؤجل إلى مرحلة لاحقة.", "Note that cross-framework mapping is deferred to a later phase.")],
    done: bi("تمييز الانطباق المؤكد عن المشروط وغير المحسوم.", "Distinguished confirmed, conditional, and undetermined applicability.") },
  { n: 8, mod: "controls", sub: "assess", title: bi("تحقق من ضوابط العز بالأدلة", "Verify Controls with Evidence"),
    brief: bi("تحقق من التقييم الذاتي لملاك الضوابط ولا تعتمد «مطبق كلياً» دون دليل مقبول.", "Validate owner self-assessments against acceptable Evidence Vault artifacts."),
    steps: [bi("اقرأ منهجية التقييم ومعايير قبول الأدلة الأربعة.", "Read Methodology and 4-point Evidence Acceptance Criteria."), bi("افتح التقييم الذاتي وتفقد كل دليل مرتبط.", "Inspect linked Evidence items for each control."), bi("حدد الحالات التي تفتقر لدليل مقبول.", "Flag claims lacking acceptable evidence.")],
    done: bi("اعتماد الحالة الصحيحة بناءً على الأدلة فقط.", "Control statuses verified strictly by evidence.") },
  { n: 9, mod: "sama", sub: "assess", title: bi("تمرين مرجعي على SAMA CSF", "SAMA CSF Reference Exercise"),
    brief: bi("وصف تدريبي افتراضي لخمسة مجالات فرعية ضمن SAMA CSF. قيّم كل مجال من 0 إلى 5 كتمرين مستقل لا كتقييم لشركة العز.", "A fictional learning exercise across five SAMA CSF subdomains. Score each 0–5 as a standalone exercise, not an AlEzz assessment."),
    steps: [bi("اقرأ تعريف مستويات النضج (المستوى المستهدف: 3).", "Read Levels 0–5 cumulative rubric (Target: Level 3)."), bi("اقرأ وصف كل مجال واختر المستوى المناسب.", "Score each subdomain narrative."), bi("اضغط «تحقق من الإجابات» لمعرفة عدد المجالات دون الحد الأدنى.", "Check answers to count subdomains below Level 3.")],
    done: bi("تقييم جميع المجالات الخمسة ومقارنتها بالمستوى 3.", "All 5 subdomains scored against Level 3.") },
  { n: 10, mod: "privacy", sub: "ropa", title: bi("سجل المعالجة وحادثة التسرب", "Review RoPA & Breach Deadline"),
    brief: bi("فاطمة الشمري (مسؤولة حماية البيانات) تطلب مراجعة سجل المعالجة وحساب مهلة إبلاغ الحادثة INC-2026-114.", "Fatima Al-Shammari (DPO) requested a RoPA review and breach deadline calculation."),
    steps: [bi("قارن مدة الحفظ المسجلة بمدة السياسة في سجل المعالجة.", "Compare Recorded vs Policy Retention."), bi("حدد النقل خارج المملكة دون تقييم، والبيانات الحساسة المصنفة خطأ.", "Spot cross-border transfer without TIA and mislabeled sensitive data."), bi("احسب موعد الـ 72 ساعة للحادثة INC-2026-114.", "Calculate the 72-hour deadline for INC-2026-114.")],
    done: bi("رصد مخالفات سجل المعالجة وحساب الموعد بالساعة (2026-11-13 14:00).", "Flagged RoPA defects and verified 2026-11-13 14:00.") },
  { n: 11, mod: "audit", sub: "wp1", title: bi("اختبر الضوابط وصنّف الملاحظة", "Audit Workpapers & Draft Finding"),
    brief: bi("هند السليم طلبت مراجعة أوراق العمل الثلاث وتصنيف فقرات مسودة الملاحظة الخمس.", "Hind Al-Saleem requested review of WP-01..WP-03 and labeling the 5-part draft finding."),
    steps: [bi("WP-01: قارن آخر يوم عمل بتاريخ تعطيل الحساب.", "WP-01: compare Last Day vs Disabled Date."), bi("WP-02: قارن تاريخ اعتماد التغيير بتاريخ التنفيذ.", "WP-02: compare Approval Date vs Implementation Date."), bi("WP-03: احسب أيام التأخير عن سياسة DOC-03.", "WP-03: calculate days overdue vs DOC-03."), bi("صنّف فقرات مسودة الملاحظة الخمس.", "Label all 5 paragraphs of the Draft Finding.")],
    done: bi("تحديد الاستثناءات في كل ورقة عمل وتحقيق 5/5 في المسودة.", "Exceptions identified and 5/5 finding parts labeled.") },
  { n: 12, mod: "vendors", sub: "", title: bi("قيّم موردي العز", "Assess Vendors & SOC Location"),
    brief: bi("راجع ملفات الموردين الستة (V-01 إلى V-06) مقابل الفئات وبنود العقود وموقع تقديم الخدمة.", "Review 6 vendor files against tiering rules, contract clauses, and 4-1-3-2 location rules."),
    steps: [bi("صنّف كل مورد حسب قواعد الفئات (1/2/3).", "Assign Tier 1/2/3 using the guide card."), bi("حدد المورد الذي عقده ناقص، والمقيّم بعد التوقيع.", "Spot missing clauses and post-signature risk assessment."), bi("اكتشف مورد مركز العمليات المدارة (V-05) خارج المملكة.", "Catch offshore SOC vendor (V-05) violating 4-1-3-2.")],
    done: bi("تصنيف الموردين ورصد جميع المخالفات التعاقدية والمكانية.", "Vendors tiered and all defects identified.") },
  { n: 13, mod: "continuity", sub: "bia", title: bi("راجع تحليل أثر الأعمال والتعافي", "Review BIA & DR Test"),
    brief: bi("عمر الجهني يريد التأكد من منطقية أرقام RTO/MTPD/RPO ونتائج اختبار التعافي في أكتوبر.", "Omar Al-Juhani wants BIA numbers and October DR test results verified."),
    steps: [bi("تحقق أن RTO أقل من MTPD لكل عملية.", "Verify RTO < MTPD for every process."), bi("تحقق أن تكرار النسخ لا يتعدى RPO.", "Verify Backup Frequency ≤ RPO."), bi("قارن وقت التعافي الفعلي بـ RTO في اختبار أكتوبر.", "Compare Actual Recovery vs RTO in October DR log.")],
    done: bi("تحديد العملية المتناقضة والنسخ غير الكافي والنظام الفاشل.", "Spotted RTO>MTPD, backup>RPO, and failed DR test.") },
  { n: 14, mod: "final", sub: "", title: bi("التقييم النهائي للجنة (11 ضابطاً)", "Final Committee Assessment (11)"),
    brief: bi("آخر مهمة: قيّم 11 ضابطاً بالاعتماد على الأدلة والوثائق والحوكمة والموردين والخصوصية.", "Final task: assess 11 controls cross-referenced across the entire simulator."),
    steps: [bi("افتح كل ضابط وانتقل لروابطه المرجعية.", "Open each control's cross-reference shortcuts."), bi("اختر الحالة الصحيحة حسب منهجية التقييم.", "Select the evidence-backed status."), bi("اضغط «إرسال التقييم» للوصول إلى 11/11 وإعداد ملخص الجاهزية.", "Submit to reach 11/11 and unlock the management readiness summary.")],
    done: bi("تحقيق 11 / 11 وإعداد ملخص جاهزية الإدارة.", "Complete the assessment and document remaining gaps.") }
];

const SEED_ASSETS = [
  { id: "AST-001", name: bi("منصة التعلم وإدارة الدورات", "Learning & Course Management Platform"), type: bi("بوابة API", "API Gateway"), owner: bi("د. طارق المنصور", "Dr. Tariq Al-Mansour"), custodian: bi("فريق المنصات", "Platform SRE"), cls: bi("سري للغاية", "Restricted"), c: 4, i: 4, a: 4, rec: 4 },
  { id: "AST-002", name: bi("بوابة تسجيل المتدربين والدفع", "Trainee Registration & Payment Portal"), type: bi("تطبيق ويب", "Web App"), owner: bi("ريم الحسن", "Reem Al-Hassan"), custodian: bi("تقنية المدفوعات", "PayOps"), cls: bi("سري للغاية", "Restricted"), c: 4, i: 4, a: 3, rec: 4 },
  { id: "AST-003", name: bi("نظام البريد والمراسلات السحابي", "Cloud Email & Collaboration"), type: bi("SaaS", "SaaS"), owner: bi("خالد الزهراني", "Khalid Al-Zahrani"), custodian: bi("الدعم الفني", "IT Support"), cls: bi("سري", "Confidential"), c: 3, i: 3, a: 3, rec: 3 },
  { id: "AST-004", name: bi("جدران الحماية وبوابات VPN", "Perimeter Firewalls & VPN"), type: bi("شبكة", "Network"), owner: bi("خالد الزهراني", "Khalid Al-Zahrani"), custodian: bi("فريق الشبكات", "NetOps"), cls: bi("سري", "Confidential"), c: 3, i: 4, a: 4, rec: 4 },
  { id: "AST-005", name: bi("قاعدة بيانات المتدربين والتسجيل", "Trainee Records Database"), type: bi("قاعدة بيانات", "Database"), owner: bi("", ""), custodian: bi("مدراء قواعد البيانات", "DBA Team"), cls: bi("سري للغاية", "Restricted"), c: 4, i: 4, a: 4, rec: 4 },
  { id: "AST-006", name: bi("عملية تسجيل الدورات وتحصيل الرسوم", "Course Registration & Fee Collection"), type: bi("عملية أعمال", "Process"), owner: bi("ريم الحسن", "Reem Al-Hassan"), custodian: bi("العمليات المالية", "Finance Ops"), cls: bi("سري", "Confidential"), c: 3, i: 4, a: 3, rec: 4 },
  { id: "AST-007", name: bi("خزانة مفاتيح التوقيع الإنتاجية", "Production Signing Key Vault"), type: bi("بنية تحتية", "Infrastructure"), owner: bi("خالد الزهراني", "Khalid Al-Zahrani"), custodian: bi("أمن التشغيل", "SecOps"), cls: bi("سري للغاية", "Restricted"), c: 4, i: 4, a: 3, rec: 2 },
  { id: "AST-008", name: bi("بوابة الموارد البشرية والرواتب", "HR & Payroll Portal"), type: bi("SaaS", "SaaS"), owner: bi("سارة العمري", "Sarah Al-Omari"), custodian: bi("إدارة الموارد", "HR Ops"), cls: bi("سري", "Confidential"), c: 3, i: 3, a: 2, rec: 3 },
  { id: "AST-009", name: bi("أرشيف نسخ السجلات الأمنية", "Security Log Cold Archive"), type: bi("بيانات", "Data Asset"), owner: bi("خالد الزهراني", "Khalid Al-Zahrani"), custodian: bi("فريق SOC", "SOC Team"), cls: bi("سري", "Confidential"), c: 3, i: 4, a: 2, rec: 4 }
];

const SEED_PENDING = [
  { id: "RSK-101", title: bi("إصابة محطات الأشعة ببرمجيات خبيثة", "Malware on radiology workstations"), freq: bi("محتمل (1-2 مرة سنوياً)", "Likely (1–2x/year)"), expL: 4, expI: 3, dims: [2,3,2,2,2] },
  { id: "RSK-102", title: bi("تصدير غير مصرح لسجلات المتدربين", "Unauthorized trainee-record export"), freq: bi("ممكن (مرة كل 1-2 سنة)", "Possible (once in 1–2y)"), expL: 3, expI: 5, dims: [3,2,5,4,1] },
  { id: "RSK-103", title: bi("سوء إعداد حاوية تخزين فواتير مؤقتة", "Misconfigured staging invoice bucket"), freq: bi("ممكن (مرة كل 1-2 سنة)", "Possible (once in 1–2y)"), expL: 3, expI: 4, dims: [3,2,4,4,1] },
  { id: "RSK-104", title: bi("عطل نادر في وحدة HSM الاحتياطية", "Rare backup HSM hardware failure"), freq: bi("نادر (أقل من مرة كل 10 سنوات)", "Rare (<1 in 10y)"), expL: 1, expI: 4, dims: [2,4,1,2,3] },
  { id: "RSK-105", title: bi("خطأ مطبعي في إشعار الخصوصية الإنجليزي", "Typo in English privacy notice footer"), freq: bi("غير مرجح (مرة كل 3-5 سنوات)", "Unlikely (1 in 3–5y)"), expL: 2, expI: 1, dims: [1,1,1,1,1] },
  { id: "RSK-106", title: bi("هجوم فدية يعطل منصة التعلم", "Ransomware disrupting the learning platform"), freq: bi("ممكن (مرة كل 1-2 سنة)", "Possible (once in 1–2y)"), expL: 3, expI: 5, dims: [5,5,5,5,5] }
];

const SEED_RISKS = [
  { id: "RSK-001", title: bi("ثغرات غير مرقعة على بوابة VPN", "Unpatched edge VPN vulnerabilities"), l: 3, i: 4, status: "Open", owner: bi("خالد الزهراني", "Khalid Al-Zahrani"), approver: bi("—", "—"), due: "2027-01-10", note: bi("التحديث مجدول ضمن نافذة يناير.", "Patch scheduled in January window.") },
  { id: "RSK-004", title: bi("تأخر ربط واجهات بوابة التسجيل بـ SIEM", "Delayed SIEM onboarding of registration portal APIs"), l: 3, i: 4, status: "Open", owner: bi("ريم الحسن", "Reem Al-Hassan"), approver: bi("—", "—"), due: "2026-10-20", note: bi("متأخر حسب تاريخ المحاكاة الحالي.", "Overdue against the current simulation date.") },
  { id: "RSK-005", title: bi("تأخر بسيط في تحديث دليل المستخدم", "Minor delay in user guide update"), l: 1, i: 2, status: "Accepted", owner: bi("سارة العمري", "Sarah Al-Omari"), approver: bi("سارة العمري (قائدة GRC)", "Sarah Al-Omari (GRC Lead)"), due: "—", note: bi("قبول صحيح ضمن صلاحية قائدة GRC.", "Valid low-risk acceptance.") },
  { id: "RSK-007", title: bi("نسخ احتياطية غير مشفرة في موقع ثانوي", "Unencrypted backup replica in secondary DC"), l: 3, i: 5, status: "Accepted", owner: bi("خالد الزهراني", "Khalid Al-Zahrani"), approver: bi("خالد الزهراني (مدير تقنية)", "Khalid Al-Zahrani (IT Dir)"), due: "—", note: bi("مخالفة: خطر مرتفع (15) يتطلب موافقة الرئيس التنفيذي.", "Violation: High risk (15) requires CEO approval.") },
  { id: "RSK-012", title: bi("منح صلاحيات مميزة يدوياً دون تتبع", "Manual privileged access bypass"), l: 4, i: 4, planL: 2, planI: 3, status: "Open", owner: bi("خالد الزهراني", "Khalid Al-Zahrani"), approver: bi("—", "—"), due: "2027-02-28", note: bi("الخطر المتبقي المتوقع بعد الخطة: L2×I3 = 6 (متوسط).", "Planned residual after remediation: L2×I3 = 6 (Medium).") }
];

const SEED_KRIS = [
  { id: "KRI-01", name: bi("تحديثات حرجة متأخرة أكثر من 14 يوماً", "Critical patches overdue > 14 days"), val: "8", thr: "≤ 3", breach: true },
  { id: "KRI-02", name: bi("حسابات منتهية الخدمة نشطة > 24 ساعة", "Terminated accounts active > 24h"), val: "2", thr: "0", breach: true },
  { id: "KRI-03", name: bi("تفعيل MFA للمسؤولين", "Admin MFA enrollment"), val: "100%", thr: "100%", breach: false },
  { id: "KRI-04", name: bi("مصادر سجلات منقطعة > 24 ساعة", "Log sources silent > 24h"), val: "3", thr: "0", breach: true },
  { id: "KRI-05", name: bi("نسبة النقر على التصيد التجريبي", "Simulated phishing click rate"), val: "3.8%", thr: "≤ 5%", breach: false },
  { id: "KRI-06", name: bi("موردين حرجين دون تقييم مخاطر محدث", "Critical vendors missing updated assessment"), val: "1", thr: "0", breach: true }
];

const SEED_DOCS = [
  { id: "DOC-01", title: bi("سياسة أمن المعلومات", "Information Security Policy"), type: bi("سياسة", "Policy"), ver: "v3.1", approver: bi("د. طارق المنصور (CEO)", "Dr. Tariq Al-Mansour (CEO)"), nextReview: "2026-09-01",
    body: bi("تحدد هذه السياسة التزام الإدارة العليا بحماية بيانات المتدربين والموظفين والأصول التشغيلية.\n\n[ملاحظة مراجعة: تاريخ المراجعة القادمة 2026-09-01 قد يكون متأخراً حسب تاريخ المحاكاة.]", "Defines executive commitment to protecting trainee and employee data and operational assets.\n\n[AUDIT NOTE: Next Review 2026-09-01 may be overdue against the active simulation date.]") },
  { id: "DOC-02", title: bi("سياسة التحكم في الوصول", "Access Control Policy"), type: bi("سياسة", "Policy"), ver: "v2.2", approver: bi("د. طارق المنصور (CEO)", "Dr. Tariq Al-Mansour (CEO)"), nextReview: "2027-04-01",
    body: bi("البند 1: أقل صلاحية لازمة لكل مستخدم.\nالبند 2: طول كلمة المرور 14 خانة على الأقل.\n\n[خلل: ينقصها بند صريح للمصادقة متعددة العوامل وإدارة الحسابات المميزة وفق 2-2-3.]", "Clause 1: Least privilege for all users.\nClause 2: Minimum 14-char passwords.\n\n[DEFECT: Missing mandatory MFA / privileged access sub-clause aligned to 2-2-3.]") },
  { id: "DOC-03", title: bi("معيار النسخ الاحتياطي والاستعادة", "Backup & Restoration Standard"), type: bi("معيار", "Standard"), ver: "v2.0", approver: bi("د. طارق المنصور (CEO)", "Dr. Tariq Al-Mansour (CEO)"), nextReview: "2027-06-01",
    body: bi("يجب إجراء اختبار استعادة كامل لقواعد البيانات الحرجة كل 90 يوماً تقويمياً على الأقل، وتوثيق زمن الاستعادة الفعلي.", "Full restoration testing for critical databases must be executed at least every 90 calendar days with actual recovery time logged.") },
  { id: "DOC-04", title: bi("سياسة الاستخدام المقبول", "Acceptable Use Policy"), type: bi("سياسة", "Policy"), ver: "v1.5", approver: bi("مدير تقنية المعلومات", "IT Director"), nextReview: "2027-03-15",
    body: bi("تضبط الاستخدام المقبول للأجهزة والشبكة الداخلية.\n\n[خلل: السياسات يجب اعتمادها من الرئيس التنفيذي وليس مدير تقنية المعلومات.]", "Governs acceptable use of corporate devices and networks.\n\n[DEFECT: Policies must be approved by the CEO, not the IT Director.]") },
  { id: "DOC-05", title: bi("سياسة تصعيد الحوادث", "Incident Escalation Policy"), type: bi("سياسة", "Policy"), ver: "v1.1", approver: bi("د. طارق المنصور (CEO)", "Dr. Tariq Al-Mansour (CEO)"), nextReview: "2027-05-01",
    body: bi("الخطوة 1: افتح نظام التذاكر واضغط Create.\nالخطوة 2: الصق لقطة شاشة من لوحة التنبيهات.\nالخطوة 3: اختر Sev1 واضغط Assign.\n\n[خلل: تصنيف خاطئ! المحتوى إجراءات تشغيلية (إجراء Procedure) وليس سياسة.]", "Step 1: Open Jira and click Create.\nStep 2: Paste alert screenshot.\nStep 3: Pick Sev1 and click Assign.\n\n[DEFECT: Misclassified! Step-by-step tool instructions are a Procedure, not a Policy.]") },
  { id: "DOC-06", title: bi("معيار التشفير وإدارة المفاتيح", "Cryptography & Key Standard"), type: bi("معيار", "Standard"), ver: "v2.0", approver: bi("د. طارق المنصور (CEO)", "Dr. Tariq Al-Mansour (CEO)"), nextReview: "2027-08-01",
    body: bi("يفرض TLS 1.3 أثناء النقل وAES-256 أثناء التخزين وحفظ مفاتيح التوقيع داخل HSM.", "Enforces TLS 1.3 in transit, AES-256 at rest, and HSM storage for signing keys.") }
];

const SEED_EXCEPTIONS = [
  { id: "EXC-01", ctrl: "2-10", reason: bi("تكامل قديم مع نظام إدارة الدورات بانتظار تحديث المورد", "Legacy learning-management integration awaiting vendor patch"), approver: bi("د. طارق المنصور", "Dr. Tariq Al-Mansour"), expiry: "2027-02-28", status: "Active" },
  { id: "EXC-02", ctrl: "2-2-3", reason: bi("حساب طوارئ مؤقت دون MFA أثناء الترحيل", "Temporary break-glass account without MFA"), approver: bi("مدير تقنية المعلومات", "IT Director"), expiry: "2026-10-01", status: "Active" },
  { id: "EXC-03", ctrl: "2-12-3-5", reason: bi("بيئة تطوير معزولة معفاة من الحفظ 12 شهراً", "Isolated dev sandbox exempted from 12m logs"), approver: bi("سارة العمري", "Sarah Al-Omari"), expiry: "2027-06-30", status: "Active" }
];

const SEED_OBLIGATIONS = [
  { id: "REG-01", fw: "NCA ECC-2:2024", name: bi("الضوابط الأساسية للأمن السيبراني", "Essential Cybersecurity Controls"), entity: bi("شركة العز للتدريب", "AlEzz Training Company"), status: "Pending Assessment", just: bi("لم يُحسم الانطباق؛ يلزم التحقق من صفة الجهة الحكومية التابعة أو ملكية/تشغيل/استضافة بنية تحتية وطنية حساسة.", "Applicability is undetermined; verify government affiliation or CNI ownership, operation, or hosting.") },
  { id: "REG-02", fw: "NCA CCC-2:2024", name: bi("ضوابط الأمن السيبراني للحوسبة السحابية", "Cloud Cybersecurity Controls"), entity: bi("شركة العز للتدريب", "AlEzz Training Company"), status: "Pending Assessment", just: bi("يلزم التحقق من دور الشركة كمقدم خدمة سحابية أو مشترك ضمن نطاق NCA، وليس مجرد استخدام أي خدمة سحابية.", "Verify CSP/CST role and NCA scope; ordinary cloud use alone does not establish applicability.") },
  { id: "REG-03", fw: "SAMA CSF", name: bi("إطار الأمن السيبراني للبنك المركزي السعودي", "SAMA Cyber Security Framework"), entity: bi("شركة العز للتدريب", "AlEzz Training Company"), status: "Reference Only", just: bi("مرجع محفوظ للمقارنة والتعلم. لا يُفترض أن شركة العز جهة خاضعة لإشراف ساما.", "Retained as a learning/reference framework. AlEzz is not assumed to be SAMA-regulated.") },
  { id: "REG-04", fw: "Saudi PDPL", name: bi("نظام حماية البيانات الشخصية ولوائحه التنفيذية", "Personal Data Protection Law and Implementing Regulations"), entity: bi("شركة العز للتدريب", "AlEzz Training Company"), status: "Assessment Required", just: bi("يلزم تقييم أنشطة معالجة البيانات الشخصية وأدوار الشركة (متحكم/معالج) والنطاق والاستثناءات ذات الصلة.", "Assess personal-data processing activities, controller/processor roles, territorial scope, and relevant exclusions.") }
];

const SEED_CONTROLS = [
  { id: "1-2", dom: bi("الحوكمة", "Governance"), title: bi("استقلالية إدارة الأمن السيبراني", "Cybersecurity Dept Independence"), pr: "High", self: "implemented", ev: "EV-01" },
  { id: "1-4", dom: bi("الحوكمة", "Governance"), title: bi("اعتماد السياسات ومراجعتها دورياً", "Policy Approval & Review Cycle"), pr: "High", self: "implemented", ev: "EV-02" },
  { id: "1-5", dom: bi("الحوكمة", "Governance"), title: bi("حوكمة المخاطر وصلاحية القبول", "Risk Management & Acceptance"), pr: "High", self: "partial", ev: "EV-03" },
  { id: "2-2", dom: bi("الدفاع", "Defense"), title: bi("إدارة الهويات والتحكم في الوصول", "Identity & Access Management"), pr: "High", self: "implemented", ev: "EV-04" },
  { id: "2-2-3", dom: bi("الدفاع", "Defense"), title: bi("المصادقة متعددة العوامل والحسابات المميزة", "MFA & Privileged Access"), pr: "High", self: "implemented", ev: "EV-05" },
  { id: "2-9", dom: bi("الدفاع", "Defense"), title: bi("النسخ الاحتياطي واختبار الاستعادة", "Backups & Restore Testing"), pr: "High", self: "implemented", ev: "EV-07" },
  { id: "2-10", dom: bi("الدفاع", "Defense"), title: bi("إدارة الثغرات والتحديثات", "Vulnerability Management"), pr: "Medium", self: "partial", ev: "" },
  { id: "2-12", dom: bi("الدفاع", "Defense"), title: bi("رصد الأحداث الأمنية", "Event Logging & Monitoring"), pr: "High", self: "implemented", ev: "EV-08" },
  { id: "2-12-3-5", dom: bi("الدفاع", "Defense"), title: bi("الاحتفاظ بالسجلات الأمنية 12 شهراً", "12-Month Log Retention"), pr: "High", self: "implemented", ev: "EV-08" },
  { id: "2-13", dom: bi("الدفاع", "Defense"), title: bi("الاستجابة للحوادث والإبلاغ", "Incident Response & Notification"), pr: "Medium", self: "partial", ev: "EV-09" },
  { id: "2-15", dom: bi("الدفاع", "Defense"), title: bi("اعتماد التغييرات قبل التنفيذ", "Change Approval Before Deploy"), pr: "Medium", self: "implemented", ev: "EV-06" },
  { id: "3-1", dom: bi("الاستمرارية", "Resilience"), title: bi("تحليل أثر الأعمال والتعافي", "BIA & DR Resilience"), pr: "High", self: "implemented", ev: "EV-07" },
  { id: "4-1", dom: bi("الموردين", "Third Parties"), title: bi("تقييم مخاطر الموردين وعقودهم", "Vendor Risk & Contract Clauses"), pr: "High", self: "implemented", ev: "EV-10" },
  { id: "4-1-3-2", dom: bi("الموردين", "Third Parties"), title: bi("تقديم خدمات SOC داخل المملكة", "In-Kingdom Managed SOC Delivery"), pr: "High", self: "implemented", ev: "EV-10" },
  { id: "4-2", dom: bi("الموردين", "Third Parties"), title: bi("إنهاء العلاقة وحذف البيانات", "Vendor Exit & Data Deletion"), pr: "Medium", self: "implemented", ev: "EV-11" }
];

const SEED_EVIDENCE = [
  { id: "EV-01", name: bi("الهيكل التنظيمي المعتمد", "Approved Org Chart"), ctrl: "1-2", sys: "HRIS", date: "2026-10-15", valid: true, text: "CEO -> IT Director -> Cybersecurity Lead (Non-independent reporting line documented)." },
  { id: "EV-02", name: bi("لقطة شاشة لسجل السياسات", "Policy Register Screenshot"), ctrl: "1-4", sys: "SharePoint", date: "", valid: false, text: "[REJECTED: No date stamp, no URL/header, cropped image showing DOC-01 overdue and DOC-04 wrong approver.]" },
  { id: "EV-03", name: bi("تصدير سجل المخاطر Q4", "Risk Register Q4 Export"), ctrl: "1-5", sys: "TadreebBox", date: "2026-11-10", valid: true, text: "RSK-007 (Score 15, High) accepted by IT Director without CEO sign-off." },
  { id: "EV-04", name: bi("تقرير تعطيل حسابات المغادرين", "Offboarding AD Export (WP-01)"), ctrl: "2-2", sys: "Active Directory", date: "2026-11-12", valid: true, text: "2 of 6 sampled departing accounts disabled late (EMP-302 +11 days, EMP-305 +5 days)." },
  { id: "EV-05", name: bi("تقرير MFA + سجل الاستثناءات", "MFA Report & Exceptions"), ctrl: "2-2-3", sys: "Entra ID", date: "2026-11-08", valid: true, text: "EXC-02 break-glass exception expired 2026-10-01 but remains Active." },
  { id: "EV-06", name: bi("عينة تذاكر التغيير WP-02", "Change Tickets Export (WP-02)"), ctrl: "2-15", sys: "Jira ITSM", date: "2026-11-11", valid: true, text: "CHG-203 deployed 2 days BEFORE approval; CHG-205 deployed with missing approval." },
  { id: "EV-07", name: bi("تقرير اختبار الاستعادة أكتوبر", "October Restore & DR Log"), ctrl: "2-9", sys: "Veeam", date: "2026-10-18", valid: false, text: "Last full DB restore test: 2026-06-15 (63 days overdue vs 90-day DOC-03!). Telecare DR took 6.5h vs 4h RTO." },
  { id: "EV-08", name: bi("إعدادات حفظ السجلات 13 شهراً", "SIEM 13-Month Retention Config"), ctrl: "2-12-3-5", sys: "Azure Sentinel", date: "2026-11-12", valid: true, text: "{\n  \"workspace\": \"alezz-sec-demo\",\n  \"retentionMonths\": 13,\n  \"integrityLock\": true\n}" },
  { id: "EV-09", name: bi("تقرير حادثة الخصوصية INC-2026-114", "Privacy Breach Report"), ctrl: "2-13", sys: "IR Portal", date: "2026-11-14", valid: true, text: "Discovered: 2026-11-10 14:00 (+03:00). 72h deadline passed 2026-11-13 14:00 (OVERDUE)." },
  { id: "EV-10", name: bi("ملف عقود الموردين وSOC", "Vendor Contracts & SOC File"), ctrl: "4-1-3-2", sys: "CLM", date: "2026-11-05", valid: true, text: "V-05 (Managed SOC) delivers 100% outside KSA (violates 4-1-3-2). V-02 missing breach SLA." },
  { id: "EV-11", name: bi("تقرير تصدير 6 أشهر فقط", "6-Month Partial Log Export"), ctrl: "4-2", sys: "Archive", date: "2026-11-01", valid: false, text: "[WEAK: Only covers 6 months of logs; vendor exit deletion certificate missing.]" }
];

const SEED_SAMA = [
  { id: "S-1", dom: bi("الحوكمة والاستراتيجية", "Governance & Strategy"), exp: 3, desc: bi("ميثاق معتمد وميزانية سنوية وسياسات مراجعة سنوياً ومؤشرات ترفع للجنة.", "Approved charter, annual budget, yearly policy reviews, metrics reported to committee.") },
  { id: "S-2", dom: bi("إدارة الهويات والوصول", "Identity & Access"), exp: 2, desc: bi("إجراءات RBAC وMFA موجودة، لكن المراجعة الدورية تم تخطيها مرتين.", "RBAC & MFA documented, but periodic access reviews skipped twice.") },
  { id: "S-3", dom: bi("العمليات والرصد", "Security Operations"), exp: 1, desc: bi("سجلات محلية يتم تفقدها عند وجود بلاغ فقط دون مركز رصد رسمي.", "Local logs checked reactively upon complaints without formal SIEM runbook.") },
  { id: "S-4", dom: bi("إدارة الثغرات", "Vulnerability Management"), exp: 3, desc: bi("فحص شهري آلي وتتبع SLAs ومراجعة إغلاق قبل رفع التقارير.", "Monthly automated scans, tracked SLAs, verified closure before reporting.") },
  { id: "S-5", dom: bi("الأطراف الثالثة", "Third-Party Risk"), exp: 2, desc: bi("استبيان للموردين الجدد دون تطبيق سياسة تصنيف موحدة أو متابعة مستمرة.", "New-vendor questionnaire exists without consistent tiering or ongoing reviews.") }
];

const SEED_ROPA = [
  { id: "PRV-01", act: bi("إدارة التسجيل والحضور", "Enrollment & Attendance Management"), cat: bi("بيانات المتدربين", "Trainee Identifiers"), sens: true, ret: bi("7 سنوات", "7y"), pol: bi("7 سنوات", "7y"), xb: false, tia: true },
  { id: "PRV-02", act: bi("استبيانات رضا المتدربين", "Trainee Satisfaction Surveys"), cat: bi("تواصل", "Contact"), sens: false, ret: bi("6 سنوات", "6y"), pol: bi("2 سنة", "2y"), xb: false, tia: true },
  { id: "PRV-03", act: bi("تحليلات استخدام التطبيق", "App Telemetry"), cat: bi("معرّفات تقنية", "Telemetry IDs"), sens: false, ret: bi("3 سنوات", "3y"), pol: bi("3 سنوات", "3y"), xb: true, tia: false },
  { id: "PRV-04", act: bi("طلبات التسهيلات الصحية للمتدربين", "Trainee Health Accommodation Requests"), cat: bi("بيانات صحية حساسة", "Sensitive Health Data"), sens: true, ret: bi("5 سنوات", "5y"), pol: bi("5 سنوات", "5y"), xb: false, tia: true },
  { id: "PRV-05", act: bi("رواتب الموظفين", "Employee Payroll"), cat: bi("موارد بشرية", "HR/Bank"), sens: true, ret: bi("5 سنوات", "5y"), pol: bi("5 سنوات", "5y"), xb: false, tia: true }
];

const SEED_WP1 = [
  { emp: "EMP-301", last: "2026-09-10", dis: "2026-09-10" },
  { emp: "EMP-302", last: "2026-09-20", dis: "2026-10-01" },
  { emp: "EMP-303", last: "2026-10-05", dis: "2026-10-06" },
  { emp: "EMP-304", last: "2026-10-18", dis: "2026-10-18" },
  { emp: "EMP-305", last: "2026-11-01", dis: "2026-11-06" }
];
const SEED_WP2 = [
  { id: "CHG-201", app: "2026-10-02", dep: "2026-10-04" },
  { id: "CHG-202", app: "2026-10-09", dep: "2026-10-10" },
  { id: "CHG-203", app: "2026-10-20", dep: "2026-10-18" },
  { id: "CHG-204", app: "2026-11-01", dep: "2026-11-03" },
  { id: "CHG-205", app: "", dep: "2026-11-11" }
];
const SEED_FINDING = [
  { id: "f1", ans: "Criteria", text: bi("وفقاً للضابط 2-2 وسياسة التحكم بالوصول، يجب تعطيل حسابات الموظفين المغادرين خلال 24 ساعة من آخر يوم عمل.", "Per control 2-2 and the Access Control Policy, departing staff accounts must be disabled within 24 hours.") },
  { id: "f2", ans: "Condition", text: bi("أظهر فحص 5 موظفين في WP-01 تأخر تعطيل حسابين بشكل كبير (EMP-302 متأخر 11 يوماً، وEMP-305 متأخر 5 أيام).", "Testing 5 staff in WP-01 found 2 late revocations (EMP-302 +11 days, EMP-305 +5 days).") },
  { id: "f3", ans: "Cause", text: bi("يعتمد إشعار المغادرة على البريد الإلكتروني اليدوي دون ربط آلي بين نظام الموارد البشرية والدليل النشط.", "Offboarding relies on manual emails without HRIS-to-AD automation.") },
  { id: "f4", ans: "Impact", text: bi("يزيد بقاء الحسابات النشطة من خطر الوصول غير المصرح به لبيانات المتدربين.", "Active departed accounts elevate unauthorized access risk to trainee records.") },
  { id: "f5", ans: "Recommendation", text: bi("ربط نظام الموارد البشرية بالدليل النشط لتعطيل الحسابات تلقائياً ومراجعة تقرير شهري للاستثناءات.", "Automate HRIS-to-AD account disablement and review monthly exception reports.") }
];

const SEED_VENDORS = [
  { id: "V-01", name: bi("خدمة الاستضافة السحابية التعليمية", "Education Cloud Hosting"), svc: bi("استضافة سحابية", "IaaS Hosting"), access: bi("بيانات متدربين", "Trainee Data"), loc: bi("الرياض، السعودية", "Riyadh, KSA"), defTier: "1", signed: "2026-02-01", risk: "2026-01-12", conf: true, breach: true, policy: true },
  { id: "V-02", name: bi("شريك واجهة التأمين", "Insurance API Partner"), svc: bi("ربط API", "API Gateway"), access: bi("بيانات فواتير", "Billing Data"), loc: bi("جدة، السعودية", "Jeddah, KSA"), defTier: "1", signed: "2026-03-10", risk: "2026-02-20", conf: true, breach: false, policy: true },
  { id: "V-03", name: bi("منصة التدريب الإلكتروني", "Staff LMS Vendor"), svc: bi("تدريب داخلي", "Training SaaS"), access: bi("بيانات موظفين", "Internal"), loc: bi("الدمام، السعودية", "Dammam, KSA"), defTier: "2", signed: "2026-04-01", risk: "2026-05-15", conf: true, breach: true, policy: true },
  { id: "V-04", name: bi("بوابة الرسائل النصية", "SMS OTP Provider"), svc: bi("رسائل تحقق", "SMS OTP"), access: bi("أرقام هواتف", "Phone Numbers"), loc: bi("الرياض، السعودية", "Riyadh, KSA"), defTier: "2", signed: "2026-01-20", risk: "2026-01-05", conf: true, breach: true, policy: true },
  { id: "V-05", name: bi("شيلد أوبس SOC المدار", "ShieldOps Managed SOC"), svc: bi("مراقبة أمنية 24/7", "24/7 Managed SOC"), access: bi("سجلات SIEM", "SIEM Logs"), loc: bi("خارج المملكة", "Outside KSA"), defTier: "1", signed: "2026-02-15", risk: "2026-01-28", conf: true, breach: true, policy: true },
  { id: "V-06", name: bi("مستلزمات المكاتب", "Office Supplies Co."), svc: bi("طباعة وقرطاسية", "Stationery"), access: bi("لا يوجد", "None"), loc: bi("الرياض، السعودية", "Riyadh, KSA"), defTier: "3", signed: "2026-06-01", risk: "2026-05-20", conf: true, breach: true, policy: true }
];

const SEED_BIA = [
  { id: "BIA-01", name: bi("منصة التعلم وإدارة الدورات", "Learning & Course Management Platform"), mtpd: 4, rto: 2, rpo: 1, bkp: 1 },
  { id: "BIA-02", name: bi("بوابة التصوير والعيادات عن بعد", "Imaging & Telecare Portal"), mtpd: 6, rto: 10, rpo: 2, bkp: 2 },
  { id: "BIA-03", name: bi("تحصيل رسوم الدورات", "Course Fee Collection"), mtpd: 8, rto: 4, rpo: 1, bkp: 4 },
  { id: "BIA-04", name: bi("مستودع التقارير التشغيلية", "Operational Reporting DW"), mtpd: 48, rto: 24, rpo: 12, bkp: 12 }
];
const SEED_DR = [
  { sys: bi("منصة التعلم وإدارة الدورات", "Learning & Course Management Platform"), date: "2026-10-18", rto: 2, actual: 1.7, ok: true },
  { sys: bi("بوابة التصوير والعيادات عن بعد", "Imaging & Telecare Portal"), date: "2026-10-18", rto: 4, actual: 6.5, ok: false },
  { sys: bi("تحصيل رسوم الدورات", "Course Fee Collection"), date: "2026-10-19", rto: 4, actual: 3.2, ok: true }
];

const SEED_FINAL = [
  { id: "FA-01", ctrl: "1-2", title: bi("استقلالية إدارة الأمن السيبراني", "Cybersecurity Independence"), exp: "not", refs: [{ mod: "governance", sub: "org", id: "", lbl: "Org" }, { mod: "evidence", sub: "", id: "EV-01", lbl: "EV-01" }], hint: bi("تحقق من ارتباط الإدارة في الهيكل التنظيمي.", "Check who Cybersecurity reports to.") },
  { id: "FA-02", ctrl: "1-4", title: bi("اعتماد السياسات ومراجعتها", "Policy Approval & Review"), exp: "partial", refs: [{ mod: "documents", sub: "library", id: "", lbl: "Docs" }, { mod: "evidence", sub: "", id: "EV-02", lbl: "EV-02" }], hint: bi("DOC-01 متأخرة وDOC-04 معتمدة من غير الرئيس.", "DOC-01 overdue & DOC-04 wrong approver.") },
  { id: "FA-03", ctrl: "1-5", title: bi("حوكمة قبول المخاطر", "Risk Acceptance Governance"), exp: "partial", refs: [{ mod: "risks", sub: "register", id: "RSK-007", lbl: "RSK-007" }, { mod: "evidence", sub: "", id: "EV-03", lbl: "EV-03" }], hint: bi("RSK-007 قُبلت بصلاحية أقل من المطلوب.", "RSK-007 accepted below required authority.") },
  { id: "FA-04", ctrl: "2-2", title: bi("تعطيل حسابات المغادرين", "Deprovisioning on Exit"), exp: "partial", refs: [{ mod: "audit", sub: "wp1", id: "", lbl: "WP-01" }, { mod: "evidence", sub: "", id: "EV-04", lbl: "EV-04" }], hint: bi("تم العثور على حالتين متأخرتين في العينة.", "2 late revocations found in WP-01.") },
  { id: "FA-05", ctrl: "2-2-3", title: bi("MFA والحسابات المميزة", "MFA & Privileged Access"), exp: "partial", refs: [{ mod: "documents", sub: "exceptions", id: "EXC-02", lbl: "EXC-02" }, { mod: "evidence", sub: "", id: "EV-05", lbl: "EV-05" }], hint: bi("بند ناقص في DOC-02 واستثناء EXC-02 منتهٍ.", "DOC-02 missing clause & EXC-02 expired.") },
  { id: "FA-06", ctrl: "2-9", title: bi("اختبار الاستعادة كل 90 يوماً", "90-Day Restore Testing"), exp: "not", refs: [{ mod: "audit", sub: "wp3", id: "", lbl: "WP-03" }, { mod: "evidence", sub: "", id: "EV-07", lbl: "EV-07" }], hint: bi("الاختبار متأخر 63 يوماً عن سياسة DOC-03.", "Restore test is 63 days overdue vs DOC-03.") },
  { id: "FA-07", ctrl: "2-12-3-5", title: bi("الاحتفاظ بالسجلات 12 شهراً", "12-Month Log Retention"), exp: "implemented", refs: [{ mod: "evidence", sub: "", id: "EV-08", lbl: "EV-08" }], hint: bi("EV-08 يُظهر 13 شهراً مع قفل سلامة وتاريخ واضح.", "EV-08 proves 13 months with integrity lock.") },
  { id: "FA-08", ctrl: "2-13", title: bi("الإبلاغ عن تسرب البيانات 72 ساعة", "72h Breach Notification"), exp: "not", refs: [{ mod: "privacy", sub: "incidents", id: "INC-2026-114", lbl: "INC-2026-114" }, { mod: "evidence", sub: "", id: "EV-09", lbl: "EV-09" }], hint: bi("فات موعد الإبلاغ المحدد في 2026-11-13 14:00.", "Deadline 2026-11-13 14:00 already passed.") },
  { id: "FA-09", ctrl: "2-15", title: bi("اعتماد التغييرات قبل التنفيذ", "Change Approval Before Deploy"), exp: "partial", refs: [{ mod: "audit", sub: "wp2", id: "", lbl: "WP-02" }, { mod: "evidence", sub: "", id: "EV-06", lbl: "EV-06" }], hint: bi("تغييران في WP-02 نُفّذا دون اعتماد مسبق.", "2 changes in WP-02 lacked prior approval.") },
  { id: "FA-10", ctrl: "4-1-3-2", title: bi("موقع تقديم SOC داخل المملكة", "In-Kingdom Managed SOC"), exp: "not", refs: [{ mod: "vendors", sub: "", id: "V-05", lbl: "V-05" }, { mod: "evidence", sub: "", id: "EV-10", lbl: "EV-10" }], hint: bi("المورد V-05 يقدم الخدمة من خارج المملكة.", "V-05 operates SOC outside Saudi Arabia.") },
  { id: "FA-11", ctrl: "4-2", title: bi("جاهزية الخروج وحذف البيانات", "Vendor Exit & Deletion Evidence"), exp: "not", refs: [{ mod: "evidence", sub: "", id: "EV-11", lbl: "EV-11" }], hint: bi("الدليل EV-11 غير مكتمل ولا يثبت حذف البيانات.", "EV-11 is weak and lacks deletion proof.") }
];

/* ===================== STATE ===================== */
function defaultState() {
  const pend = {}, sama = {}, find = {}, fa = {}, vTier = {}, ctrls = {};
  SEED_PENDING.forEach(p => pend[p.id] = { l: "", i: "", chk: false });
  SEED_SAMA.forEach(s => sama[s.id] = "");
  SEED_FINDING.forEach(f => find[f.id] = "");
  SEED_FINAL.forEach(f => fa[f.id] = { st: "", note: "" });
  SEED_VENDORS.forEach(v => vTier[v.id] = v.defTier);
  SEED_CONTROLS.forEach(c => ctrls[c.id] = { st: "unassessed", just: "", ev: c.ev || "" });
  return {
    lang: "ar",
    mode: "sandbox",
    simDate: "2026-11-15",
    theme: "light",
    sampleLoaded: false,
    missionsDone: [],
    bannerDismissed: false,
    pend, sama, find, fa, vTier, ctrls,
    breachAns: "",
    finalSubmitted: false,
    ale: { asset: "تعطل منصة التوجيه الطبي", av: 250000, ef: 40, aro: 0.5, cost: 20000, red: 70 }
  };
}

function sanitizeState(raw) {
  const d = defaultState();
  if (!raw || typeof raw !== "object") return d;
  d.lang = raw.lang === "en" ? "en" : "ar";
  d.mode = raw.mode === "guided" ? "guided" : "sandbox";
  d.simDate = /^\d{4}-\d{2}-\d{2}$/.test(String(raw.simDate || "")) ? String(raw.simDate) : "2026-11-15";
  d.theme = raw.theme === "dark" ? "dark" : "light";
  d.sampleLoaded = Boolean(raw.sampleLoaded);
  if (Array.isArray(raw.missionsDone)) d.missionsDone = [...new Set(raw.missionsDone.filter(n => Number.isInteger(n) && n >= 1 && n <= 14))];
  d.bannerDismissed = Boolean(raw.bannerDismissed);
  if (raw.pend && typeof raw.pend === "object") SEED_PENDING.forEach(p => {
    const x = raw.pend[p.id]; if (x) d.pend[p.id] = { l: x.l >= 1 && x.l <= 5 ? Number(x.l) : "", i: x.i >= 1 && x.i <= 5 ? Number(x.i) : "", chk: Boolean(x.chk) };
  });
  if (raw.sama && typeof raw.sama === "object") SEED_SAMA.forEach(s => { const v = raw.sama[s.id]; if (v !== "" && v >= 0 && v <= 5) d.sama[s.id] = Number(v); });
  if (raw.find && typeof raw.find === "object") SEED_FINDING.forEach(f => { d.find[f.id] = String(raw.find[f.id] ?? "").slice(0, 24); });
  if (raw.fa && typeof raw.fa === "object") SEED_FINAL.forEach(f => { const x = raw.fa[f.id]; if (x) d.fa[f.id] = { st: VALID_STATUS.has(x.st) ? x.st : "", note: String(x.note ?? "").slice(0, 240) }; });
  if (raw.vTier && typeof raw.vTier === "object") SEED_VENDORS.forEach(v => { if (["1","2","3"].includes(String(raw.vTier[v.id]))) d.vTier[v.id] = String(raw.vTier[v.id]); });
  if (raw.ctrls && typeof raw.ctrls === "object") SEED_CONTROLS.forEach(c => { const x = raw.ctrls[c.id]; if (x) d.ctrls[c.id] = { st: VALID_STATUS.has(x.st) ? x.st : "unassessed", just: String(x.just ?? "").slice(0, 240), ev: String(x.ev ?? "").slice(0, 20) }; });
  d.breachAns = String(raw.breachAns ?? "").slice(0, 32);
  d.finalSubmitted = Boolean(raw.finalSubmitted);
  if (raw.ale && typeof raw.ale === "object") d.ale = { asset: String(raw.ale.asset ?? d.ale.asset).slice(0, 100), av: clamp(raw.ale.av ?? 250000, 0), ef: clamp(raw.ale.ef ?? 40, 0, 100), aro: clamp(raw.ale.aro ?? 0.5, 0), cost: clamp(raw.ale.cost ?? 20000, 0), red: clamp(raw.ale.red ?? 70, 0, 100) };
  return d;
}

let persistenceBlocked = false;
function loadState() {
  try {
    return readPersistedState({ storageKey: STORAGE_KEY, defaultState, sanitizeState, schemaVersion: SCHEMA_VERSION });
  } catch (error) {
    if (error instanceof UnsupportedSchemaVersionError) {
      persistenceBlocked = true;
      console.warn(error.message);
    }
    return defaultState();
  }
}
const store = createStore(loadState());
let state = store.getState();
function saveState() {
  if (persistenceBlocked) return false;
  return writePersistedState({ storageKey: STORAGE_KEY, schemaVersion: SCHEMA_VERSION, state });
}
TODAY = state.simDate;
let curMod = state.mode === "guided" ? "missions" : "dashboard";
let curSub = "";
let fromFinal = false;
let riskFilter = "All";
let assetIssuesOnly = false;
let ctrlQuery = "";
let evQuery = "";

/* Apply Language & Direction */
function applyLang() {
  const isAr = state.lang === "ar";
  document.documentElement.lang = state.lang;
  document.documentElement.dir = isAr ? "rtl" : "ltr";
  document.getElementById("brandTitle").textContent = t(UI.brandTitle);
  document.getElementById("brandSub").textContent = t(UI.brandSub);
  document.getElementById("dateLbl").textContent = t(UI.dateLbl);
  document.getElementById("simDateInput").value = TODAY;
  document.getElementById("modeToggle").textContent = state.mode === "sandbox"
    ? t(bi("التبديل إلى المسار الموجّه", "Switch to Guided Lab"))
    : t(bi("التبديل إلى المساحة الحرة", "Switch to Free Sandbox"));
  document.getElementById("modeToggle").title = state.mode === "sandbox"
    ? t(bi("المساحة الحرة مفتوحة؛ انتقل إلى المهام الإرشادية", "Free Sandbox is active; switch to the guided mission track"))
    : t(bi("المسار الموجّه مفتوح؛ انتقل إلى مساحة العمل الحرة", "Guided Lab is active; switch to the open workspace"));
  document.getElementById("themeToggle").textContent = state.theme === "dark" ? "☀" : "☾";
  document.documentElement.dataset.theme = state.theme;
  document.getElementById("roleLbl").textContent = t(UI.roleLbl);
  document.getElementById("globalSearch").placeholder = t(UI.searchPh);
  document.getElementById("langBtn").textContent = isAr ? "EN" : "العربية";
  document.getElementById("importBtn").innerHTML = `<span>${esc(t(UI.importBtn))}</span>`;
  document.getElementById("exportBtn").innerHTML = `<span>${esc(t(UI.exportBtn))}</span>`;
  document.getElementById("resetBtn").innerHTML = `<span>${esc(t(UI.resetBtn))}</span>`;
  document.getElementById("modalClose").textContent = t(UI.close);
  document.getElementById("simBannerText").innerHTML = t(UI.simBanner);
}

function toast(msg, kind = "ok") {
  const w = document.getElementById("toastWrap");
  const el = document.createElement("div");
  el.className = "toast" + (kind === "err" ? " err" : kind === "warn" ? " warn" : "");
  el.textContent = msg;
  w.appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

function openModal(title, bodyHtml, footHtml = "") {
  document.getElementById("modalTitle").textContent = title;
  document.getElementById("modalBody").innerHTML = bodyHtml;
  document.getElementById("modalFoot").innerHTML = footHtml || `<button class="btn primary" type="button" id="mDoneBtn">${esc(t(UI.done))}</button>`;
  document.getElementById("modalBackdrop").classList.remove("hidden");
  const d = document.getElementById("mDoneBtn"); if (d) d.onclick = closeModal;
}
function closeModal() { document.getElementById("modalBackdrop").classList.add("hidden"); }

function calcCtrlMetrics() {
  let tw = 0, ew = 0, verified = 0, gaps = 0, warn = 0, na = 0;
  for (const c of SEED_CONTROLS) {
    const s = state.ctrls[c.id];
    const w = PRIORITY_WEIGHT[c.pr] || 1;
    const evObj = SEED_EVIDENCE.find(e => e.id === s.ev);
    const evOk = Boolean(evObj && evObj.valid);
    if (s.st === "na" && s.just.trim()) { na++; continue; }
    tw += w;
    if (s.st === "implemented") { if (evOk) { ew += w; verified++; } else { warn++; gaps++; } }
    else if (s.st === "partial") { ew += w * 0.5; gaps++; }
    else if (s.st === "na") { warn++; gaps++; }
    else gaps++;
  }
  return { pct: tw ? Math.round((ew / tw) * 100) : 0, tw, ew, verified, gaps, warn, na };
}

function renderSidebar() {
  const sb = document.getElementById("sidebar");
  sb.innerHTML = NAV_GROUPS.map(g => `
    <div class="nav-group">
      <div class="nav-group-label">${esc(t(g.label))}</div>
      ${g.items.map(it => `<button class="nav-item${curMod === it.id ? " active" : ""}" type="button" data-mod="${it.id}">
        <span>${esc(t(it.label))}</span>${it.badge ? `<span class="nav-badge ltr-token">${esc(it.badge())}</span>` : ""}
      </button>`).join("")}
    </div>`).join("");
  sb.querySelectorAll(".nav-item").forEach(b => b.onclick = () => {
    fromFinal = false; navigate(b.dataset.mod);
    sb.classList.remove("open"); document.getElementById("sidebarBackdrop").classList.remove("open");
  });
}

function navigate(mod, sub = "", highlightId = "", viaFinal = false) {
  curMod = mod; curSub = sub;
  if (viaFinal) fromFinal = true;
  if (mod === "final") fromFinal = false;
  const rb = document.getElementById("returnBanner");
  if (fromFinal && mod !== "final") {
    rb.classList.remove("hidden");
    rb.innerHTML = `<span>${t(UI.returnBanner)}</span><button class="btn sm primary" type="button" id="retFin">${esc(t(UI.returnBtn))}</button>`;
    document.getElementById("retFin").onclick = () => navigate("final");
  } else rb.classList.add("hidden");
  renderSidebar(); renderView();
  if (highlightId) {
    requestAnimationFrame(() => {
      const el = document.querySelector(`[data-rec="${CSS.escape(highlightId)}"]`);
      if (el) { el.scrollIntoView({ behavior: "smooth", block: "center" }); el.classList.add("flash-highlight"); setTimeout(() => el.classList.remove("flash-highlight"), 2000); }
    });
  }
}

function head(group, title, sub, actions = "") {
  return `<div class="breadcrumb"><span>${esc(t(UI.brandTitle))}</span><span>/</span><span>${esc(t(group))}</span><span>/</span><strong>${esc(t(title))}</strong></div>
  <div class="page-head"><div><h1>${esc(t(title))}</h1><p>${esc(t(sub))}</p></div><div class="filters no-print" style="margin:0">${actions}</div></div>`;
}


function switchMode(mode) {
  state.mode = mode === "guided" ? "guided" : "sandbox";
  curMod = state.mode === "guided" ? "missions" : "dashboard";
  curSub = "";
  saveState(); applyLang(); renderSidebar(); renderView();
}
function loadSampleAssessment() {
  // Pre-populate the fictional assessment with evidence-backed and intentionally defective outcomes.
  SEED_CONTROLS.forEach(c => {
    state.ctrls[c.id] = { st: c.self, just: "", ev: c.ev || "" };
  });
  SEED_FINAL.forEach(f => { state.fa[f.id] = { st: f.exp, note: "Sample scenario answer" }; });
  state.finalSubmitted = true;
  state.sampleLoaded = true;
  state.mode = "sandbox";
  curMod = "dashboard";
  saveState(); applyLang(); renderSidebar(); renderView();
  toast(t(bi("تم تحميل التقييم التجريبي. راجع التحذيرات والفجوات.", "Sample loaded. Review the evidence warnings and open gaps.")), "ok");
}
function updateSimulationDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return;
  const d = new Date(value + "T00:00:00Z");
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0,10) !== value) return;
  TODAY = value;
  state.simDate = value;
  saveState();
  renderView();
  toast(t(bi("تم تحديث تاريخ المحاكاة.", "Simulation date updated.")), "ok");
}

/* ===================== MODULE RENDERERS ===================== */
function renderView() {
  const root = document.getElementById("viewRoot");
  const map = { missions: rMissions, dashboard: rDashboard, assets: rAssets, risks: rRisks, governance: rGov, documents: rDocs, obligations: rObl, regulatory: rRegulatory, controls: rCtrls, evidence: rEv, sama: rSama, privacy: rPrivacy, audit: rAudit, vendors: rVendors, continuity: rCont, final: rFinal };
  (map[curMod] || rMissions)(root);
}

function rMissions(root) {
  const done = state.missionsDone.length, pct = Math.round((done / 14) * 100);
  root.innerHTML = head(bi("مساحة العمل", "Workspace"), bi("المهام", "Missions"), bi("مهمة كل مودل في المسار، وبطاقة الشركة.", "14-mission training track and company profile.")) + `
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-block-end:10px">
        <h2 style="margin:0">${esc(t(bi("بطاقة الشركة", "Company Profile")))}</h2>
        <span class="badge blue">${esc(t(bi("تاريخ اليوم:", "Today:")))} ${ltr(TODAY)}</span>
      </div>
      <div class="table-wrap"><table class="kv-table"><tbody>
        <tr><th>${esc(t(bi("الشركة", "Company")))}</th><td><strong>${esc(t(bi("شركة العز للتدريب", "AlEzz Training Company")))}</strong> (${ltr("alezz-training.example")})</td></tr>
        <tr><th>${esc(t(bi("المدينة / الموظفين", "City / Headcount")))}</th><td>${esc(t(bi("مكة المكرمة", "Makkah")))} · ${esc(t(bi("غير محدد", "Not specified")))}</td></tr>
        <tr><th>${esc(t(bi("البنية التحتية الوطنية", "CNI Role")))}</th><td>${esc(t(bi("لا يُفترض في هذا السيناريو امتلاك أو تشغيل أو استضافة بنية تحتية وطنية حساسة. يجب التحقق من ذلك قبل تحديد انطباق ECC.", "This scenario does not assume AlEzz owns, operates, or hosts a Critical National Infrastructure. Verify before determining ECC applicability.")))}</td></tr>
        <tr><th>${esc(t(bi("صاحب الصلاحية", "CEO / Authority")))}</th><td>${esc(t(bi("د. طارق المنصور (الرئيس التنفيذي)", "Dr. Tariq Al-Mansour (CEO)")))}</td></tr>
        <tr><th>${esc(t(bi("الوضع التنظيمي المفترض", "Assumed Regulatory Profile")))}</th><td><strong>${esc(t(bi("لا توجد شركة مالية تابعة مفترضة", "No financial subsidiary assumed")))}</strong> — ${esc(t(bi("لا يُفترض خضوع شركة العز لإشراف ساما.", "AlEzz is not assumed to be SAMA-regulated.")))}</td></tr>
      </tbody></table></div>
    </div>
    <div class="card">
      <div style="display:flex;justify-content:space-between;margin-block-end:6px"><strong>${esc(t(bi("تقدم المهام", "Mission Progress")))}</strong><span class="ltr-token">${done} / 14 (${pct}%)</span></div>
      <div class="progress"><i style="width:${pct}%"></i></div>
    </div>
    <div class="grid-2">${SEED_MISSIONS.map(m => {
      const ok = state.missionsDone.includes(m.n);
      return `<article class="mission-card${ok ? " done" : ""}">
        <div class="m-head">
          <div><strong style="font-size:14.5px;color:var(--navy)">${esc(t(m.title))}</strong><p style="margin:4px 0 0;font-size:12.5px;color:var(--muted)">${esc(t(m.brief))}</p></div>
          <span class="m-num ltr-token">${ok ? "✓ " : ""}${m.n}/14</span>
        </div>
        <ol class="m-steps">${m.steps.map(s => `<li>${esc(t(s))}</li>`).join("")}</ol>
        <div class="m-done"><strong>${esc(t(bi("وش يعتبر خلصت:", "Done criteria:")))}</strong> ${esc(t(m.done))}</div>
        <div class="m-actions">
          <button class="btn primary sm m-open" type="button" data-mod="${m.mod}" data-sub="${m.sub}">${esc(t(bi("افتح المهمة", "Open Module")))}</button>
          <button class="btn sm m-tog" type="button" data-n="${m.n}">${esc(t(ok ? bi("إلغاء الإنجاز", "Reopen") : bi("تحديد كمنجز", "Mark Done")))}</button>
        </div>
      </article>`;
    }).join("")}</div>`;
  root.querySelectorAll(".m-open").forEach(b => b.onclick = () => navigate(b.dataset.mod, b.dataset.sub));
  root.querySelectorAll(".m-tog").forEach(b => b.onclick = () => {
    const n = Number(b.dataset.n);
    state.missionsDone = state.missionsDone.includes(n) ? state.missionsDone.filter(x => x !== n) : [...state.missionsDone, n];
    saveState(); renderSidebar(); rMissions(root);
  });
}

function rDashboard(root) {
  const cm = calcCtrlMetrics();
  const hiRisks = SEED_RISKS.filter(r => r.l * r.i >= 10).length;
  const overdueDocs = SEED_DOCS.filter(d => d.nextReview < TODAY).length;
  const offshore = SEED_VENDORS.some(v => v.id === "V-05");
  root.innerHTML = head(bi("مساحة العمل", "Workspace"), bi("لوحة المعلومات", "Dashboard"), bi("ملخص تنفيذي حي للضوابط والمخاطر والمهام.", "Live executive posture across controls, risks, and missions."),
    `<button class="btn primary no-print" type="button" id="printSumBtn">${esc(t(bi("طباعة الملخص التنفيذي", "Print Executive Summary")))}</button>`) + `
    <div class="card workspace-intro">
      <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:14px;flex-wrap:wrap">
        <div style="flex:1;min-width:230px">
          <h2 style="margin-bottom:5px">${esc(t(bi("مساحة التقييم الحرة", "Free Sandbox Workspace")))}</h2>
          <p style="margin:0;font-size:12.5px;color:var(--slate)">${esc(t(bi("استكشف السجلات والضوابط والأدلة والموردين مباشرة دون الحاجة إلى إكمال المهام. جميع بيانات سيناريو العز خيالية ومحفوظة محلياً في هذا المتصفح.", "Explore registers, controls, evidence, and vendors immediately—no missions required. All AlEzz scenario data are fictional and stored locally in this browser.")))}</p>
          <div class="mode-hint">${esc(t(bi("المسار الموجّه متاح للتعلّم خطوة بخطوة.", "The Guided Lab remains available as a step-by-step learning track.")))}</div>
        </div>
        <div class="workspace-actions no-print">
          <button class="btn primary" id="loadSampleBtn" type="button">${esc(t(bi("تحميل تقييم تجريبي مكتمل", "Load Sample Completed Assessment")))}</button>
          <button class="btn" id="guidedModeBtn" type="button">${esc(t(bi("فتح المسار الموجّه", "Open Guided Lab")))}</button>
        </div>
      </div>
      ${state.sampleLoaded ? `<p style="margin:10px 0 0;font-size:11px;color:var(--green);font-weight:700">✓ ${esc(t(bi("تم تحميل بيانات التقييم التجريبي — يمكنك تعديلها أو إعادة ضبطها.", "Sample assessment loaded — edit it freely or reset the demo.")))}</p>` : ""}
    </div>
    <div class="grid-4" style="margin-block-end:16px">
      <div class="kpi"><span>${esc(t(bi("نسبة الضوابط الموزونة", "Weighted Verified Score")))}</span><strong>${ltr(cm.pct + "%")}</strong><small>${cm.verified} ${esc(t(bi("مطبق بدليل", "verified")))}</small></div>
      <div class="kpi"><span>${esc(t(bi("فجوات مفتوحة / غير موثقة", "Open / Unverified Gaps")))}</span><strong>${ltr(cm.gaps)}</strong><small>${cm.warn} ${esc(t(bi("تحذيرات أدلة", "evidence warnings")))}</small></div>
      <div class="kpi"><span>${esc(t(bi("المهام المنجزة", "Missions Completed")))}</span><strong>${ltr(state.missionsDone.length + "/14")}</strong><small>${hiRisks} ${esc(t(bi("مخاطر مرتفعة/حرجة", "High/Critical risks")))}</small></div>
      <div class="kpi"><span>${esc(t(bi("بوابة الموردين", "Vendor Gate")))}</span><strong style="font-size:17px;color:var(--red)">${esc(t(offshore ? bi("موقوفة", "Blocked") : bi("جاهزة", "Ready")))}</strong><small>${overdueDocs} ${esc(t(bi("وثيقة متأخرة", "overdue doc")))}</small></div>
    </div>
    <div class="card">
      <h2>${esc(t(bi("أبرز الملاحظات المرصودة في البيئة", "Live Defect Alerts")))}</h2>
      <ul style="margin:0;padding-inline-start:20px;font-size:13px;color:var(--slate);line-height:1.8">
        <li>${ltr("AST-005")} / ${ltr("AST-007")}: ${esc(t(bi("أصل بدون مالك، وأصل بأهمية مسجلة أقل من max(C,I,A).", "Unowned asset & criticality mismatch.")))}</li>
        <li>${ltr("RSK-007")} / ${ltr("RSK-004")}: ${esc(t(bi("قبول خطر مرتفع دون صلاحية الرئيس، وخطة معالجة متأخرة.", "Unauthorized risk acceptance & overdue plan.")))}</li>
        <li>${ltr("DOC-01")} / ${ltr("EXC-02")}: ${esc(t(bi("وثيقة متأخرة عن المراجعة واستثناء منتهٍ ما زال سارياً.", "Overdue policy review & expired active exception.")))}</li>
        <li>${ltr("INC-2026-114")}: ${esc(t(bi("تجاوز موعد الـ72 ساعة للإبلاغ (2026-11-13 14:00).", "Exceeded 72h notification deadline.")))}</li>
        <li>${ltr("V-05")}: ${esc(t(bi("مورد SOC مدار يعمل خارج المملكة بالمخالفة لـ 4-1-3-2.", "Managed SOC operating outside KSA (4-1-3-2).")))}</li>
      </ul>
    </div>`;
  document.getElementById("printSumBtn").onclick = () => window.print();
  const sampleBtn = document.getElementById("loadSampleBtn");
  if (sampleBtn) sampleBtn.onclick = loadSampleAssessment;
  const guidedBtn = document.getElementById("guidedModeBtn");
  if (guidedBtn) guidedBtn.onclick = () => switchMode("guided");
}

function rAssets(root) {
  const rows = SEED_ASSETS.filter(a => {
    const mx = Math.max(a.c, a.i, a.a);
    return !assetIssuesOnly || !t(a.owner) || a.rec < mx;
  });
  root.innerHTML = head(bi("المخاطر والأصول", "Risk & Assets"), bi("الأصول", "Assets"), bi("مراجعة الملكية والتصنيف وحساب الأهمية = max(C, I, A).", "Audit ownership, classification, and criticality = max(C, I, A).")) + `
    <div class="card">
      <div class="filters"><label style="display:flex;align-items:center;gap:6px;font-size:12.5px;font-weight:600"><input type="checkbox" id="aIss"${assetIssuesOnly ? " checked" : ""}> ${esc(t(bi("إظهار الأخطاء فقط", "Show Defects Only")))}</label></div>
      <div class="table-wrap"><table>
        <thead><tr><th>ID</th><th>${esc(t(bi("الأصل", "Asset")))}</th><th>${esc(t(bi("النوع", "Type")))}</th><th>${esc(t(bi("المالك", "Owner")))}</th><th>${esc(t(bi("التصنيف", "Class")))}</th><th>C/I/A</th><th>${esc(t(bi("المسجلة", "Recorded")))}</th><th>${esc(t(bi("الفحص", "Check")))}</th></tr></thead>
        <tbody>${rows.map(a => {
          const mx = Math.max(a.c, a.i, a.a), unowned = !t(a.owner), badRec = a.rec < mx;
          return `<tr data-rec="${a.id}">
            <td>${ltr(a.id)}</td><td><strong>${esc(t(a.name))}</strong></td><td><span class="badge slate">${esc(t(a.type))}</span></td>
            <td>${unowned ? `<span class="badge red">${esc(t(bi("فارغ", "Empty")))}</span>` : esc(t(a.owner))}</td>
            <td>${esc(t(a.cls))}</td><td>${ltr(`${a.c}/${a.i}/${a.a}`)}</td><td>${ltr(a.rec)}</td>
            <td>${badRec ? `<span class="badge red">${esc(t(bi("خطأ", "Mismatch")))} (=${mx})</span>` : `<span class="badge green">${esc(t(bi("سليم", "OK")))}</span>`}</td>
          </tr>`;
        }).join("")}</tbody>
      </table></div>
    </div>`;
  document.getElementById("aIss").onchange = e => { assetIssuesOnly = e.target.checked; rAssets(root); };
}

function rRisks(root) {
  const sub = curSub || "register";
  const tabs = [
    ["register", bi("سجل المخاطر", "Risk Register")],
    ["pending", bi("بانتظار التقييم", "Pending (6)")],
    ["criteria", bi("المعايير والمصفوفة", "Criteria & Matrix")],
    ["appetite", bi("شهية المخاطر", "Risk Appetite")],
    ["kri", bi("مؤشرات المخاطر", "KRIs")],
    ["ale", bi("التحليل الكمي ALE", "Quantitative ALE")]
  ];
  let body = "";
  if (sub === "register") {
    const fl = ["All", "Open", "Accepted", "Overdue"];
    const flLbl = { All: bi("الكل", "All"), Open: bi("مفتوحة", "Open"), Accepted: bi("مقبولة", "Accepted"), Overdue: bi("متأخرة", "Overdue") };
    const rows = SEED_RISKS.filter(r => riskFilter === "All" || (riskFilter === "Overdue" ? r.status === "Open" && r.due < TODAY : r.status === riskFilter));
    body = `<div class="card"><div class="filters">${fl.map(f => `<button class="btn chip${riskFilter === f ? " active" : ""}" type="button" data-rf="${f}">${esc(t(flLbl[f]))}</button>`).join("")}</div>
      <div class="table-wrap"><table>
        <thead><tr><th>ID</th><th>${esc(t(bi("المخاطرة", "Risk")))}</th><th>L×I</th><th>${esc(t(bi("المستوى", "Level")))}</th><th>${esc(t(bi("الحالة", "Status")))}</th><th>${esc(t(bi("الموعد", "Due")))}</th><th>${esc(t(bi("ملاحظة", "Note")))}</th></tr></thead>
        <tbody>${rows.map(r => {
          const sc = r.l * r.i, lv = riskLvl(sc), ov = r.status === "Open" && r.due !== "—" && r.due < TODAY;
          return `<tr data-rec="${r.id}"><td>${ltr(r.id)}</td><td><strong>${esc(t(r.title))}</strong></td><td>${ltr(`${r.l}×${r.i}=${sc}`)}</td>
            <td><span class="badge ${lvlBadge(lv)}">${lvlText(lv)}</span></td>
            <td><span class="badge ${r.status === "Accepted" ? "blue" : "amber"}">${esc(t(r.status === "Accepted" ? bi("مقبولة", "Accepted") : bi("مفتوحة", "Open")))}</span></td>
            <td>${ov ? `<span class="badge red">${ltr(r.due)}</span>` : ltr(r.due)}</td><td style="font-size:12px">${esc(t(r.note))}</td></tr>`;
        }).join("")}</tbody>
      </table></div></div>`;
  } else if (sub === "pending") {
    body = `<div class="card"><div class="table-wrap"><table>
      <thead><tr><th>ID</th><th>${esc(t(bi("المخاطرة والتكرار", "Risk & Frequency")))}</th><th>${esc(t(bi("أبعاد الأثر", "Impact Dims")))}</th><th>L / I</th><th>${esc(t(bi("فحص", "Check")))}</th></tr></thead>
      <tbody>${SEED_PENDING.map(p => {
        const s = state.pend[p.id], sc = s.l && s.i ? s.l * s.i : 0, ok = s.chk && s.l === p.expL && s.i === p.expI;
        return `<tr data-rec="${p.id}"><td>${ltr(p.id)}</td><td><strong>${esc(t(p.title))}</strong><div style="font-size:11.5px;color:var(--muted)">${esc(t(p.freq))}</div></td>
          <td>${ltr(p.dims.join("/"))}</td>
          <td><select class="field pl" data-id="${p.id}"><option value="">L</option>${[1,2,3,4,5].map(v => `<option value="${v}"${s.l===v?" selected":""}>${v}</option>`).join("")}</select>
          <select class="field pi" data-id="${p.id}"><option value="">I</option>${[1,2,3,4,5].map(v => `<option value="${v}"${s.i===v?" selected":""}>${v}</option>`).join("")}</select>
          ${sc ? `<span class="badge ${lvlBadge(riskLvl(sc))}">${sc}</span>` : ""}</td>
          <td><button class="btn sm primary cp" type="button" data-id="${p.id}">${esc(t(bi("تحقق", "Check")))}</button> ${s.chk ? (ok ? `<span class="badge green">✓</span>` : `<span class="badge red">×</span>`) : ""}</td></tr>`;
      }).join("")}</tbody>
    </table></div></div>`;
  } else if (sub === "criteria") {
    body = `<div class="card"><h2>${esc(t(bi("حاسبة المصفوفة 5×5", "5×5 Matrix Calculator")))}</h2>
      <div class="heatmap">${[5,4,3,2,1].map(imp => `<div class="hm-axis ltr-token">${imp}</div>` + [1,2,3,4,5].map(lik => {
        const sc = lik * imp, cls = sc >= 16 ? "hm-crit" : sc >= 10 ? "hm-high" : sc >= 5 ? "hm-med" : "hm-low";
        return `<div class="hm-cell ${cls} ltr-token">${sc}</div>`;
      }).join("")).join("")}<div></div>${[1,2,3,4,5].map(l => `<div class="hm-axis ltr-token">${l}</div>`).join("")}</div></div>`;
  } else if (sub === "appetite") {
    body = `<div class="card"><h2>${esc(t(bi("صلاحية قبول المخاطر", "Risk Acceptance Authority")))}</h2><div class="table-wrap"><table>
      <thead><tr><th>${esc(t(bi("المستوى", "Level")))}</th><th>${esc(t(bi("الدرجة", "Score")))}</th><th>${esc(t(bi("صاحب الصلاحية", "Approver")))}</th></tr></thead>
      <tbody>
        <tr><td><span class="badge green">${lvlText("Low")}</span></td><td>${ltr("1–4")}</td><td>${esc(t(bi("قائدة GRC", "GRC Lead")))}</td></tr>
        <tr><td><span class="badge blue">${lvlText("Medium")}</span></td><td>${ltr("5–9")}</td><td>${esc(t(bi("الرئيس التنفيذي", "CEO")))}</td></tr>
        <tr><td><span class="badge amber">${lvlText("High")}</span></td><td>${ltr("10–15")}</td><td>${esc(t(bi("الرئيس التنفيذي", "CEO")))}</td></tr>
        <tr><td><span class="badge red">${lvlText("Critical")}</span></td><td>${ltr("16–25")}</td><td>${esc(t(bi("مجلس الإدارة / اللجنة", "Board Risk Committee")))}</td></tr>
      </tbody></table></div></div>`;
  } else if (sub === "kri") {
    body = `<div class="card"><div class="table-wrap"><table>
      <thead><tr><th>ID</th><th>${esc(t(bi("المؤشر", "Indicator")))}</th><th>${esc(t(bi("القيمة", "Value")))}</th><th>${esc(t(bi("الحد", "Threshold")))}</th><th>${esc(t(bi("الحالة", "Status")))}</th></tr></thead>
      <tbody>${SEED_KRIS.map(k => `<tr><td>${ltr(k.id)}</td><td>${esc(t(k.name))}</td><td>${ltr(k.val)}</td><td>${ltr(k.thr)}</td><td>${k.breach ? `<span class="badge red">${esc(t(bi("متجاوز", "Breached")))}</span>` : `<span class="badge green">${esc(t(bi("سليم", "OK")))}</span>`}</td></tr>`).join("")}</tbody>
    </table></div></div>`;
  } else {
    const a = state.ale, sle = a.av * (a.ef / 100), ale = sle * a.aro, res = ale * (1 - a.red / 100), ben = ale - res - a.cost;
    body = `<div class="grid-2"><div class="card">
      <div class="grid-2">
        <div><label>${esc(t(bi("قيمة الأصل (SAR)", "AV (SAR)")))}</label><input class="field" id="aAv" type="number" value="${a.av}" style="width:100%"></div>
        <div><label>${esc(t(bi("معامل التعرض %", "EF %")))}</label><input class="field" id="aEf" type="number" value="${a.ef}" style="width:100%"></div>
        <div><label>${esc(t(bi("معدل الحدوث ARO", "ARO")))}</label><input class="field" id="aAro" type="number" step="0.1" value="${a.aro}" style="width:100%"></div>
        <div><label>${esc(t(bi("تكلفة الضابط", "Control Cost")))}</label><input class="field" id="aCost" type="number" value="${a.cost}" style="width:100%"></div>
        <div><label>${esc(t(bi("نسبة الخفض %", "Mitigation %")))}</label><input class="field" id="aRed" type="number" value="${a.red}" style="width:100%"></div>
      </div></div>
      <div class="card"><div class="grid-2">
        <div class="kpi"><span>SLE</span><strong id="oSle">${ltr(fmtSAR(sle))}</strong></div>
        <div class="kpi"><span>ALE</span><strong id="oAle">${ltr(fmtSAR(ale))}</strong></div>
        <div class="kpi"><span>${esc(t(bi("المتبقي", "Residual")))}</span><strong id="oRes">${ltr(fmtSAR(res))}</strong></div>
        <div class="kpi"><span>${esc(t(bi("صافي الفائدة", "Net Benefit")))}</span><strong id="oBen" style="color:${ben >= 0 ? "var(--green)" : "var(--red)"}">${ltr(fmtSAR(ben))}</strong></div>
      </div></div></div>`;
  }
  root.innerHTML = head(bi("المخاطر والأصول", "Risk & Assets"), bi("المخاطر", "Risks"), bi("التقييم والسجل والمؤشرات والتحليل الكمي ALE.", "Assessment, register, appetite, KRIs, and ALE.")) +
    `<div class="subtabs">${tabs.map(x => `<button class="subtab${sub === x[0] ? " active" : ""}" type="button" data-sub="${x[0]}">${esc(t(x[1]))}</button>`).join("")}</div>${body}`;
  root.querySelectorAll(".subtab").forEach(b => b.onclick = () => { curSub = b.dataset.sub; rRisks(root); });
  root.querySelectorAll("[data-rf]").forEach(b => b.onclick = () => { riskFilter = b.dataset.rf; rRisks(root); });
  root.querySelectorAll(".pl").forEach(s => s.onchange = () => { state.pend[s.dataset.id].l = Number(s.value) || ""; state.pend[s.dataset.id].chk = false; saveState(); rRisks(root); });
  root.querySelectorAll(".pi").forEach(s => s.onchange = () => { state.pend[s.dataset.id].i = Number(s.value) || ""; state.pend[s.dataset.id].chk = false; saveState(); rRisks(root); });
  root.querySelectorAll(".cp").forEach(b => b.onclick = () => { const p = SEED_PENDING.find(x => x.id === b.dataset.id), s = state.pend[p.id]; s.chk = true; saveState(); rRisks(root); toast(s.l === p.expL && s.i === p.expI ? t(bi("تقييم صحيح!", "Correct score!")) : t(bi("راجع المعايير.", "Recheck criteria.")), s.l === p.expL && s.i === p.expI ? "ok" : "warn"); });
  if (sub === "ale") {
    const u = () => {
      state.ale = { ...state.ale, av: clamp(document.getElementById("aAv").value, 0), ef: clamp(document.getElementById("aEf").value, 0, 100), aro: clamp(document.getElementById("aAro").value, 0), cost: clamp(document.getElementById("aCost").value, 0), red: clamp(document.getElementById("aRed").value, 0, 100) };
      saveState();
      const s = state.ale.av * (state.ale.ef / 100), al = s * state.ale.aro, re = al * (1 - state.ale.red / 100), be = al - re - state.ale.cost;
      document.getElementById("oSle").innerHTML = ltr(fmtSAR(s)); document.getElementById("oAle").innerHTML = ltr(fmtSAR(al));
      document.getElementById("oRes").innerHTML = ltr(fmtSAR(re)); document.getElementById("oBen").innerHTML = ltr(fmtSAR(be));
      document.getElementById("oBen").style.color = be >= 0 ? "var(--green)" : "var(--red)";
    };
    ["aAv", "aEf", "aAro", "aCost", "aRed"].forEach(id => document.getElementById(id).oninput = u);
  }
}

function rGov(root) {
  const sub = curSub || "org";
  const tabs = [["org", bi("الهيكل التنظيمي", "Org Chart")], ["com", bi("اللجنة الإشرافية", "Committee")], ["raci", bi("مصفوفة RACI", "RACI")], ["sod", bi("فصل المهام", "SoD")]];
  let body = "";
  if (sub === "org") {
    body = `<div class="card"><div class="org-tree">
      <div class="org-node ceo"><strong>${esc(t(bi("د. طارق المنصور", "Dr. Tariq Al-Mansour")))}</strong><span>${esc(t(bi("الرئيس التنفيذي", "CEO")))}</span></div>
      <div class="org-line"></div>
      <div class="org-row">
        <div class="org-node conflict"><strong>${esc(t(bi("مدير تقنية المعلومات", "IT Director")))}</strong><span>${esc(t(bi("مسؤول التشغيل", "IT Operations")))}</span></div>
        <div class="org-node"><strong>${esc(t(bi("هند السليم", "Hind Al-Saleem")))}</strong><span>${esc(t(bi("المراجعة الداخلية", "Internal Audit")))}</span></div>
      </div>
      <div class="org-line"></div>
      <div class="org-node conflict"><strong>${esc(t(bi("خالد الزهراني — الأمن السيبراني", "Khalid Al-Zahrani — Cyber")))}</strong><span>${esc(t(bi("مخالفة 1-2: يرفع لمدير التقنية", "Violation 1-2: reports to IT Director")))}</span></div>
    </div></div>`;
  } else if (sub === "com") {
    body = `<div class="card"><div class="table-wrap"><table><thead><tr><th>${esc(t(bi("العضو", "Member")))}</th><th>${esc(t(bi("العضوية", "Membership")))}</th></tr></thead><tbody>
      <tr><td>${esc(t(bi("د. طارق المنصور (رئيس)", "Dr. Tariq Al-Mansour (Chair)")))}</td><td><span class="badge blue">${esc(t(bi("دائم", "Permanent")))}</span></td></tr>
      <tr><td>${esc(t(bi("مدير تقنية المعلومات", "IT Director")))}</td><td><span class="badge blue">${esc(t(bi("دائم", "Permanent")))}</span></td></tr>
      <tr><td>${esc(t(bi("قائد الأمن السيبراني", "CISO")))}</td><td><span class="badge red">${esc(t(bi("بدعوة فقط (فجوة)", "Invited Only (Gap)")))}</span></td></tr>
    </tbody></table></div></div>`;
  } else if (sub === "raci") {
    body = `<div class="card"><div class="table-wrap"><table><thead><tr><th>${esc(t(bi("النشاط", "Activity")))}</th><th>CEO</th><th>IT</th><th>CISO</th><th>Audit</th><th>${esc(t(bi("الملاحظة", "Flag")))}</th></tr></thead><tbody>
      <tr><td>${esc(t(bi("اعتماد السياسات", "Policy Approval")))}</td><td>A</td><td>I</td><td>R</td><td>I</td><td><span class="badge green">OK</span></td></tr>
      <tr><td>${esc(t(bi("خطة الحوادث", "IR Plan")))}</td><td>A</td><td>A</td><td>R</td><td>C</td><td><span class="badge red">${esc(t(bi("اثنان A", "Double A")))}</span></td></tr>
      <tr><td>${esc(t(bi("المراجعة الدورية للأصول", "Asset Review")))}</td><td>I</td><td>R</td><td>C</td><td>I</td><td><span class="badge red">${esc(t(bi("بلا A", "Zero A")))}</span></td></tr>
      <tr><td>${esc(t(bi("التدقيق المستقل", "Independent Audit")))}</td><td>I</td><td>A</td><td>C</td><td>R</td><td><span class="badge red">${esc(t(bi("خلل استقلالية", "Independence Flaw")))}</span></td></tr>
    </tbody></table></div></div>`;
  } else {
    body = `<div class="card"><div class="table-wrap"><table><thead><tr><th>${esc(t(bi("المستخدم", "User")))}</th><th>${esc(t(bi("الأدوار", "Roles")))}</th><th>${esc(t(bi("الحالة", "Status")))}</th></tr></thead><tbody>
      <tr><td>${ltr("m.salem@alezz-training.example")}</td><td>${esc(t(bi("نشر للإنتاج + اعتماد التغيير", "Deploy to Production + Approve Change")))}</td><td><span class="badge red">${esc(t(bi("تعارض SoD", "SoD Conflict")))}</span></td></tr>
      <tr><td>${ltr("s.omari@alezz-training.example")}</td><td>${esc(t(bi("قائدة GRC", "GRC Lead")))}</td><td><span class="badge green">OK</span></td></tr>
    </tbody></table></div></div>`;
  }
  root.innerHTML = head(bi("الحوكمة والامتثال", "Governance & Compliance"), bi("الحوكمة", "Governance"), bi("الهيكل التنظيمي واللجنة وRACI وفصل المهام.", "Org structure, committee, RACI, and SoD.")) +
    `<div class="subtabs">${tabs.map(x => `<button class="subtab${sub === x[0] ? " active" : ""}" type="button" data-sub="${x[0]}">${esc(t(x[1]))}</button>`).join("")}</div>${body}`;
  root.querySelectorAll(".subtab").forEach(b => b.onclick = () => { curSub = b.dataset.sub; rGov(root); });
}

function rDocs(root) {
  const sub = curSub || "library";
  let body = "";
  if (sub === "library") {
    body = `<div class="card"><div class="table-wrap"><table><thead><tr><th>ID</th><th>${esc(t(bi("الوثيقة", "Document")))}</th><th>${esc(t(bi("النوع", "Type")))}</th><th>${esc(t(bi("اعتمدها", "Approver")))}</th><th>${esc(t(bi("المراجعة القادمة", "Next Review")))}</th><th></th></tr></thead><tbody>
      ${SEED_DOCS.map(d => `<tr data-rec="${d.id}"><td>${ltr(d.id)}</td><td><strong>${esc(t(d.title))}</strong></td><td>${esc(t(d.type))}</td>
        <td>${esc(t(d.approver))}</td><td>${d.nextReview < TODAY ? `<span class="badge red">${ltr(d.nextReview)}</span>` : ltr(d.nextReview)}</td>
        <td><button class="btn sm od" type="button" data-id="${d.id}">${esc(t(bi("فتح", "Read")))}</button></td></tr>`).join("")}
    </tbody></table></div></div>`;
  } else {
    body = `<div class="card"><div class="table-wrap"><table><thead><tr><th>ID</th><th>${esc(t(bi("الضابط", "Control")))}</th><th>${esc(t(bi("السبب", "Reason")))}</th><th>${esc(t(bi("الانتهاء", "Expiry")))}</th><th>${esc(t(bi("الحالة", "Status")))}</th></tr></thead><tbody>
      ${SEED_EXCEPTIONS.map(e => `<tr data-rec="${e.id}"><td>${ltr(e.id)}</td><td>${ltr(e.ctrl)}</td><td>${esc(t(e.reason))}</td><td>${ltr(e.expiry)}</td>
        <td>${e.expiry < TODAY ? `<span class="badge red">${esc(t(bi("ساري (منتهي!)", "Active (Expired!)")))}</span>` : `<span class="badge green">${esc(t(bi("ساري", "Active")))}</span>`}</td></tr>`).join("")}
    </tbody></table></div></div>`;
  }
  root.innerHTML = head(bi("الحوكمة والامتثال", "Governance & Compliance"), bi("الوثائق", "Documents"), bi("مكتبة السياسات وسجل الاستثناءات.", "Policy library and exceptions register.")) +
    `<div class="subtabs"><button class="subtab${sub === "library" ? " active" : ""}" data-sub="library">${esc(t(bi("المكتبة", "Library")))}</button><button class="subtab${sub === "exceptions" ? " active" : ""}" data-sub="exceptions">${esc(t(bi("الاستثناءات", "Exceptions")))}</button></div>${body}`;
  root.querySelectorAll(".subtab").forEach(b => b.onclick = () => { curSub = b.dataset.sub; rDocs(root); });
  root.querySelectorAll(".od").forEach(b => b.onclick = () => { const d = SEED_DOCS.find(x => x.id === b.dataset.id); openModal(`${d.id} · ${t(d.title)}`, `<pre class="artifact" style="direction:${state.lang === "ar" ? "rtl" : "ltr"};text-align:start">${esc(t(d.body))}</pre>`); });
}

function rObl(root) {
  const sub = curSub || "register";
  const body = sub === "register"
    ? `<div class="card"><p style="margin-top:0;font-size:12.5px">${esc(t(bi("سجل أولي للمراجع التنظيمية. حالات الانطباق مؤقتة ولا تمثل رأياً قانونياً أو تأكيد امتثال.", "Initial regulatory register. Applicability statuses are provisional and are not legal determinations or compliance attestations.")))}</p>
      <div class="table-wrap"><table><thead><tr><th>ID</th><th>${esc(t(bi("الإطار", "Framework")))}</th><th>${esc(t(bi("الكيان", "Entity")))}</th><th>${esc(t(bi("الحالة", "Status")))}</th><th>${esc(t(bi("السبب / الإجراء التالي", "Rationale / Next Step")))}</th></tr></thead><tbody>
      ${SEED_OBLIGATIONS.map(o => `<tr data-rec="${o.id}"><td>${ltr(o.id)}</td><td>${ltr(o.fw)}</td><td>${esc(t(o.entity))}</td>
        <td><span class="badge ${o.status === "Assessment Required" ? "amber" : o.status === "Reference Only" ? "slate" : "blue"}">${esc(t(o.status === "Assessment Required" ? bi("يتطلب التقييم", "Assessment Required") : o.status === "Reference Only" ? bi("مرجع فقط", "Reference Only") : bi("قيد التحقق", "Pending Assessment")))}</span></td>
        <td>${esc(t(o.just))}</td></tr>`).join("")}</tbody></table></div></div>`
    : `<div class="card"><div class="empty-state"><h2>${esc(t(bi("الربط بين الأطر مؤجل", "Cross-framework mapping is deferred")))}</h2><p>${esc(t(bi("لم يتم بعد استيراد الضوابط الرسمية أو مطابقتها. سننشئ جدول الربط بعد استخراج كل ضابط والتحقق من رقمه ومصدره ونطاقه.", "No official controls have been imported or cross-mapped yet. The mapping table will be built after each control's identifier, source, and scope are verified.")))}</p></div></div>`;
  root.innerHTML = head(bi("الحوكمة والامتثال", "Governance & Compliance"), bi("الالتزامات", "Obligations"), bi("سجل أولي للانطباق؛ الربط بين الضوابط مؤجل للمرحلة التالية.", "Initial applicability register; control mapping is deferred.")) +
    `<div class="subtabs"><button class="subtab${sub === "register" ? " active" : ""}" data-sub="register">${esc(t(bi("سجل الانطباق", "Applicability Register")))}</button><button class="subtab${sub === "map" ? " active" : ""}" data-sub="map">${esc(t(bi("الربط بين الأطر", "Cross-Mapping")))}</button></div>${body}`;
  root.querySelectorAll(".subtab").forEach(b => b.onclick = () => { curSub = b.dataset.sub; rObl(root); });
}


/* ===================== REGULATORY LIBRARY ===================== */
let regulatoryLoadError = null;
const REGULATORY_FRAMEWORKS = await loadRegulatoryFrameworks(bi).catch(error => {
  regulatoryLoadError = error;
  console.error("Regulatory registry unavailable:", error);
  return [];
});

function rRegulatory(root) {
  const sub = curSub || "frameworks";
  if (!REGULATORY_FRAMEWORKS.length) {
    root.innerHTML = head(bi("الحوكمة والامتثال", "Governance & Compliance"), bi("المكتبة التنظيمية", "Regulatory Library"), bi("تعذر تحميل سجل الأطر التنظيمية.", "The framework registry could not be loaded.")) +
      `<div class="notice"><strong>${esc(t(bi("المكتبة غير متاحة حالياً.", "Registry temporarily unavailable.")))}</strong><p>${esc(t(bi("تحقق من اتصالك ثم أعد تحميل الصفحة. لم يتم استبدال بيانات المصدر أو إنشاء سجلات افتراضية.", "Check your connection and reload. No replacement or synthetic framework records were generated.")))}</p></div>`;
    return;
  }
  const statusBadge = (status) => status === "In Force" ? "green" : status === "Verified" ? "blue" : "amber";
  let body = "";
  if (sub === "frameworks") {
    body = `<div class="reg-grid">${REGULATORY_FRAMEWORKS.map(f => `<article class="card reg-card" data-rec="${f.id}">
      <div class="reg-card-top"><span class="badge ${statusBadge(f.status)}">${esc(f.status)}</span><span class="ltr-token">${esc(f.acronym)}</span></div>
      <h2>${esc(t(f.title))}</h2><p class="reg-authority">${esc(f.authority)} · ${esc(t(f.kind))}</p>
      <div class="reg-meta"><span>${esc(t(bi("الإصدار", "Version")))}</span><strong>${esc(f.version)}</strong></div>
      <p class="reg-summary">${esc(t(f.applicability))}</p>
      <div class="reg-actions"><button class="btn sm primary reg-detail" data-id="${f.id}">${esc(t(bi("تفاصيل المصدر والانطباق", "Source & Scope Details")))}</button><a class="btn sm" href="${esc(f.sourceUrl)}" target="_blank" rel="noopener noreferrer">${esc(t(bi("المصدر الرسمي", "Official Source")))} ↗</a></div>
    </article>`).join("")}</div>`;
  } else if (sub === "sources") {
    body = `<div class="card"><div class="table-wrap"><table><thead><tr><th>${esc(t(bi("المرجع", "Reference")))}</th><th>${esc(t(bi("الجهة", "Authority")))}</th><th>${esc(t(bi("نوع المصدر", "Source Type")))}</th><th>${esc(t(bi("آخر تحديث معلن", "Published Update")))}</th><th>${esc(t(bi("تحققنا في", "Verified On")))}</th><th>${esc(t(bi("الحالة", "Status")))}</th><th></th></tr></thead><tbody>
      ${REGULATORY_FRAMEWORKS.map(f => `<tr data-rec="${f.id}"><td><strong>${esc(f.acronym)}</strong><div class="reg-small">${esc(t(f.title))}</div></td><td>${esc(f.authority)}</td><td>${esc(t(f.kind))}</td><td>${esc(f.sourceUpdated || "—")}</td><td>${esc(f.verifiedOn)}</td><td><span class="badge ${statusBadge(f.status)}">${esc(f.status)}</span></td><td><a href="${esc(f.documentUrl)}" target="_blank" rel="noopener noreferrer">${esc(t(bi("فتح الوثيقة", "Open document")))} ↗</a></td></tr>`).join("")}
      </tbody></table></div><p class="reg-footnote">${esc(t(bi("تاريخ التحقق هو تاريخ مراجعة الروابط والنطاق في هذا الإصدار، وليس تاريخ اعتماد قانوني أو ضمان عدم صدور تحديث لاحق.", "Verification date records this release's source check; it is not legal approval or a guarantee that no later update exists.")))}</p></div>`;
  } else {
    const rows = [
      {id:"NCA-ECC-2024", level:bi("مشروط / غير محسوم", "Conditional / Undetermined"), why:bi("تحقق من صفة الجهة الحكومية التابعة أو ملكية/تشغيل/استضافة CNI.", "Verify government affiliation or CNI ownership, operation, or hosting.")},
      {id:"NCA-CCC-2024", level:bi("مشروط / غير محسوم", "Conditional / Undetermined"), why:bi("تحقق من دور CSP/CST ومن وقوع الطرف ضمن نطاق CCC، لا من مجرد وجود خدمة سحابية.", "Verify CSP/CST role and whether the party is in CCC scope, not merely whether cloud is used.")},
      {id:"SAMA-CSF-2017", level:bi("مرجع فقط – ليس التزامًا مفترضًا", "Reference only – not presumed applicable"), why:bi("لا يوجد افتراض بأن شركة العز عضو خاضع لإشراف ساما.", "No assumption that AlEzz is a SAMA-regulated Member Organization.")},
      {id:"SA-PDPL", level:bi("يتطلب تقييمًا", "Assessment required"), why:bi("حدد أنشطة معالجة البيانات الشخصية، مكان المعالجة، وأدوار المتحكم والمعالج والاستثناءات.", "Identify personal-data processing, location, controller/processor roles, and exclusions.")}
    ];
    body = `<div class="card"><div class="notice"><strong>${esc(t(bi("لا توجد نتيجة انطباق نهائية بعد.", "No final applicability decision yet.")))}</strong><p>${esc(t(bi("هذه مصفوفة فرز أولي لسيناريو شركة العز، وليست رأيًا قانونيًا. يجب توثيق أدلة كل قرار قبل تحويل الحالة إلى Applicable أو Not Applicable.", "This is an initial triage for the AlEzz scenario, not a legal opinion. Evidence must support each decision before changing a status to Applicable or Not Applicable.")))}</p></div>
      <div class="table-wrap"><table><thead><tr><th>${esc(t(bi("الإطار", "Framework")))}</th><th>${esc(t(bi("الحالة الأولية", "Initial Status")))}</th><th>${esc(t(bi("ما يجب التحقق منه", "What to Verify")))}</th></tr></thead><tbody>${rows.map(r => {const f=REGULATORY_FRAMEWORKS.find(x=>x.id===r.id);return `<tr><td><strong>${esc(f.acronym)}</strong></td><td><span class="badge amber">${esc(t(r.level))}</span></td><td>${esc(t(r.why))}</td></tr>`}).join("")}</tbody></table></div>
      <p class="reg-footnote">${esc(t(bi("الحالة الأولية لا تُستخدم لإصدار تقرير امتثال أو اعتماد رسمي.", "Initial statuses must not be used to issue a compliance or certification report.")))}</p></div>`;
  }
  root.innerHTML = head(bi("الحوكمة والامتثال", "Governance & Compliance"), bi("المكتبة التنظيمية", "Regulatory Library"), bi("مصادر رسمية، إصدارات، ونطاق انطباق قبل استيراد أي ضابط.", "Official sources, versions, and applicability before importing any controls.")) +
    `<div class="reg-intro"><div><strong>${esc(t(bi("TadreebBox Regulatory Library", "TadreebBox Regulatory Library")))}</strong><p>${esc(t(bi("مرجع مركزي للأطر واللوائح. لا يتضمن هذا الإصدار كتالوج ضوابط رسمية أو Mapping بين الأطر.", "A central registry for frameworks and regulations. This release contains no official control catalog or cross-framework mapping.")))}</p></div><div class="reg-stats"><span><b>4</b> ${esc(t(bi("أطر مسجلة", "Frameworks")))}</span><span><b>0</b> ${esc(t(bi("ضوابط مستوردة", "Controls imported")))}</span></div></div>
    <div class="subtabs"><button class="subtab${sub === "frameworks" ? " active" : ""}" data-sub="frameworks">${esc(t(bi("الأطر", "Frameworks")))}</button><button class="subtab${sub === "sources" ? " active" : ""}" data-sub="sources">${esc(t(bi("سجل المصادر", "Source Register")))}</button><button class="subtab${sub === "applicability" ? " active" : ""}" data-sub="applicability">${esc(t(bi("مصفوفة الانطباق", "Applicability")))}</button></div>${body}`;
  root.querySelectorAll(".subtab").forEach(b => b.onclick = () => { curSub = b.dataset.sub; rRegulatory(root); });
  root.querySelectorAll(".reg-detail").forEach(b => b.onclick = () => { const f = REGULATORY_FRAMEWORKS.find(x => x.id === b.dataset.id); openModal(`${f.acronym} · ${t(f.title)}`, `<div class="reg-modal"><p><strong>${esc(t(bi("الجهة المصدرة", "Issuing authority")))}:</strong> ${esc(f.authority)}</p><p><strong>${esc(t(bi("الإصدار", "Version")))}:</strong> ${esc(f.version)}</p><p><strong>${esc(t(bi("نطاق الانطباق بحسب المصدر", "Source applicability scope")))}:</strong> ${esc(t(f.applicability))}</p><p><strong>${esc(t(bi("ملاحظة TadreebBox", "TadreebBox note")))}:</strong> ${esc(t(f.note))}</p><p><strong>${esc(t(bi("تاريخ التحقق", "Verified on")))}:</strong> ${esc(f.verifiedOn)}</p><p><a href="${esc(f.sourceUrl)}" target="_blank" rel="noopener noreferrer">${esc(t(bi("صفحة الجهة الرسمية", "Official authority page")))} ↗</a></p><p><a href="${esc(f.documentUrl)}" target="_blank" rel="noopener noreferrer">${esc(t(bi("الوثيقة / المرجع", "Document / reference")))} ↗</a></p></div>`); });
}

function rCtrls(root) {
  const sub = curSub || "library";
  let body = "";
  if (sub === "library") {
    const list = SEED_CONTROLS.filter(c => !ctrlQuery || (c.id + t(c.title)).toLowerCase().includes(ctrlQuery.toLowerCase()));
    body = `<div class="card"><div class="filters"><input class="field" id="cq" placeholder="${esc(t(bi("بحث برمز الضابط (مثل 2-12-3-5)...", "Search control code...")))}" value="${esc(ctrlQuery)}" style="min-width:240px"></div>
      <div class="table-wrap"><table><thead><tr><th>${esc(t(bi("الرمز", "Code")))}</th><th>${esc(t(bi("المجال", "Domain")))}</th><th>${esc(t(bi("الضابط", "Control")))}</th><th>${esc(t(bi("الدليل", "EV")))}</th></tr></thead><tbody>
      ${list.map(c => `<tr data-rec="${c.id}"><td>${ltr(c.id)}</td><td>${esc(t(c.dom))}</td><td><strong>${esc(t(c.title))}</strong></td><td>${c.ev ? `<button class="btn sm jev" data-ev="${c.ev}">${ltr(c.ev)}</button>` : "—"}</td></tr>`).join("")}
      </tbody></table></div></div>`;
  } else if (sub === "assess") {
    body = `<div class="card"><div class="table-wrap"><table><thead><tr><th>${esc(t(bi("الضابط", "Control")))}</th><th>${esc(t(bi("تقييم المالك", "Self-Claim")))}</th><th>${esc(t(bi("التحقق", "Verified")))}</th><th>${esc(t(bi("الدليل", "EV")))}</th></tr></thead><tbody>
      ${SEED_CONTROLS.map(c => { const s = state.ctrls[c.id]; return `<tr><td>${ltr(c.id)} · ${esc(t(c.title))}</td><td><span class="badge slate">${esc(c.self)}</span></td>
        <td><select class="field cst" data-id="${c.id}"><option value="unassessed"${s.st==="unassessed"?" selected":""}>${esc(t(bi("غير مقيم", "Unassessed")))}</option><option value="implemented"${s.st==="implemented"?" selected":""}>${esc(t(bi("مطبق كلياً", "Implemented")))}</option><option value="partial"${s.st==="partial"?" selected":""}>${esc(t(bi("مطبق جزئياً", "Partial")))}</option><option value="not"${s.st==="not"?" selected":""}>${esc(t(bi("غير مطبق", "Not Implemented")))}</option><option value="na"${s.st==="na"?" selected":""}>${esc(t(bi("لا ينطبق", "N/A")))}</option></select></td>
        <td>${s.ev ? ltr(s.ev) : "—"}</td></tr>`; }).join("")}
    </tbody></table></div></div>`;
  } else {
    body = `<div class="card"><h2>${esc(t(bi("منهجية التقييم ومعايير قبول الأدلة", "Methodology & Evidence Rules")))}</h2>
      <ul style="font-size:13px;line-height:1.8;padding-inline-start:20px">
        <li>${esc(t(bi("مطبق كلياً = 1 (يتطلب دليلاً مقبولاً، وبدونه يساوي 0).", "Implemented = 1 (requires valid evidence; otherwise scores 0).")))}</li>
        <li>${esc(t(bi("مطبق جزئياً = 0.5 | غير مطبق = 0 | لا ينطبق = يُستبعد فقط مع مبرر مكتوب.", "Partial = 0.5 | Not Implemented = 0 | N/A = excluded only when justified.")))}</li>
        <li>${esc(t(bi("شروط الدليل المقبول: تاريخ واضح + اسم النظام + مصدر موثوق + مطابقة النطاق.", "Evidence criteria: clear date + system name + verifiable source + full scope match.")))}</li>
      </ul></div>`;
  }
  root.innerHTML = head(bi("الحوكمة والامتثال", "Governance & Compliance"), bi("الضوابط", "Controls"), bi("مكتبة أمثلة الضوابط التدريبية ومنهجية التقييم والتقييم الذاتي.", "Illustrative training controls, methodology, and self-assessment; not imported from official frameworks.")) +
    `<div class="subtabs"><button class="subtab${sub === "library" ? " active" : ""}" data-sub="library">${esc(t(bi("مكتبة أمثلة الضوابط التدريبية", "Illustrative Controls Library")))}</button><button class="subtab${sub === "method" ? " active" : ""}" data-sub="method">${esc(t(bi("منهجية التقييم", "Methodology")))}</button><button class="subtab${sub === "assess" ? " active" : ""}" data-sub="assess">${esc(t(bi("التقييم الذاتي", "Self-Assessment")))}</button></div>${body}`;
  root.querySelectorAll(".subtab").forEach(b => b.onclick = () => { curSub = b.dataset.sub; rCtrls(root); });
  const cq = document.getElementById("cq"); if (cq) cq.oninput = e => { ctrlQuery = e.target.value; rCtrls(root); };
  root.querySelectorAll(".jev").forEach(b => b.onclick = () => navigate("evidence", "", b.dataset.ev));
  root.querySelectorAll(".cst").forEach(s => s.onchange = () => { state.ctrls[s.dataset.id].st = s.value; saveState(); });
}

function rEv(root) {
  const list = SEED_EVIDENCE.filter(e => !evQuery || (e.id + t(e.name) + e.ctrl).toLowerCase().includes(evQuery.toLowerCase()));
  root.innerHTML = head(bi("الضمان", "Assurance"), bi("الأدلة", "Evidence Vault"), bi("فحص الأدلة المرفوعة والتأكد من التاريخ والنظام والمصدر.", "Inspect artifacts for date, system, source, and completeness.")) + `
    <div class="card"><div class="filters"><input class="field" id="eq" placeholder="${esc(t(bi("بحث برقم الدليل EV-...", "Search EV-...")))}" value="${esc(evQuery)}"></div>
      <div class="table-wrap"><table><thead><tr><th>ID</th><th>${esc(t(bi("الدليل", "Artifact")))}</th><th>${esc(t(bi("الضابط", "Control")))}</th><th>${esc(t(bi("النظام", "System")))}</th><th>${esc(t(bi("التاريخ", "Date")))}</th><th>${esc(t(bi("الحالة", "Status")))}</th><th></th></tr></thead><tbody>
      ${list.map(e => `<tr data-rec="${e.id}"><td>${ltr(e.id)}</td><td><strong>${esc(t(e.name))}</strong></td><td>${ltr(e.ctrl)}</td><td>${ltr(e.sys)}</td><td>${e.date ? ltr(e.date) : `<span class="badge red">${esc(t(bi("ناقص", "Missing")))}</span>`}</td>
        <td><span class="badge ${e.valid ? "green" : "red"}">${esc(t(e.valid ? bi("صالح للفحص", "Inspectable") : bi("ضعيف/مرفوض", "Weak/Rejected")))}</span></td>
        <td><button class="btn sm oev" data-id="${e.id}">${esc(t(bi("معاينة", "Preview")))}</button></td></tr>`).join("")}
      </tbody></table></div></div>`;
  document.getElementById("eq").oninput = e => { evQuery = e.target.value; rEv(root); };
  root.querySelectorAll(".oev").forEach(b => b.onclick = () => { const e = SEED_EVIDENCE.find(x => x.id === b.dataset.id); openModal(`${e.id} · ${t(e.name)}`, `<pre class="artifact">${esc(e.text)}</pre>`); });
}

function rSama(root) {
  const sub = curSub || "assess";
  let body = sub === "levels"
    ? `<div class="card"><h2>${esc(t(bi("مستويات النضج 0–5 (تمرين تعليمي؛ الحد الأدنى 3 للمنشآت الأعضاء)", "Maturity Levels 0–5 (learning exercise; Level 3 minimum for Member Organizations)")))}</h2>
      <p style="font-size:13px">${esc(t(bi("المستوى 0 غير موجود | 1 عشوائي | 2 قابل للتكرار جزئياً | 3 معرّف ومنفذ باستمرار (الهدف) | 4 مُدار بالمؤشرات | 5 محسّن آلياً.", "L0 None | L1 Ad-hoc | L2 Repeatable | L3 Defined (Target) | L4 Managed | L5 Optimized.")))}</p></div>`
    : `<div class="card"><div class="filters"><button class="btn primary sm" id="chkSama">${esc(t(bi("تحقق من الإجابات", "Check Answers")))}</button></div>
      <div class="table-wrap"><table><thead><tr><th>${esc(t(bi("المجال", "Subdomain")))}</th><th>${esc(t(bi("وصف الوضع الحالي", "Interview Narrative")))}</th><th>${esc(t(bi("المستوى", "Level")))}</th></tr></thead><tbody>
      ${SEED_SAMA.map(s => `<tr><td><strong>${esc(t(s.dom))}</strong></td><td style="font-size:12.5px">${esc(t(s.desc))}</td>
        <td><select class="field ssel" data-id="${s.id}"><option value="">—</option>${[0,1,2,3,4,5].map(v => `<option value="${v}"${state.sama[s.id]===v?" selected":""}>${v}</option>`).join("")}</select>
        ${state.sama[s.id] !== "" && state.sama[s.id] < 3 ? `<span class="badge red">${esc(t(bi("دون الهدف", "< L3")))}</span>` : ""}</td></tr>`).join("")}
      </tbody></table></div></div>`;
  root.innerHTML = head(bi("الضمان", "Assurance"), bi("مختبر مرجعي لإطار SAMA CSF", "SAMA CSF Reference Lab"), bi("تمرين تعليمي مستقل؛ لا يفترض خضوع شركة العز لإشراف ساما.", "Standalone learning exercise; does not imply AlEzz is SAMA-regulated.")) +
    `<div class="subtabs"><button class="subtab${sub === "assess" ? " active" : ""}" data-sub="assess">${esc(t(bi("تقييم النضج", "Assessment")))}</button><button class="subtab${sub === "levels" ? " active" : ""}" data-sub="levels">${esc(t(bi("مستويات النضج", "Levels")))}</button></div>${body}`;
  root.querySelectorAll(".subtab").forEach(b => b.onclick = () => { curSub = b.dataset.sub; rSama(root); });
  root.querySelectorAll(".ssel").forEach(s => s.onchange = () => { state.sama[s.dataset.id] = s.value === "" ? "" : Number(s.value); saveState(); rSama(root); });
  const cs = document.getElementById("chkSama"); if (cs) cs.onclick = () => { const ok = SEED_SAMA.filter(s => state.sama[s.id] === s.exp).length; toast(`${ok} / 5 ${t(bi("إجابات صحيحة (3 مجالات دون الهدف التدريبي).", "correct (3 below the illustrative target)."))}`, ok === 5 ? "ok" : "warn"); };
}

function rPrivacy(root) {
  const sub = curSub || "ropa";
  let body = sub === "ropa"
    ? `<div class="card"><div class="table-wrap"><table><thead><tr><th>ID</th><th>${esc(t(bi("النشاط", "Activity")))}</th><th>${esc(t(bi("الحفظ المسجل / السياسة", "Ret / Policy")))}</th><th>${esc(t(bi("نقل دولي / TIA", "Cross-Border / TIA")))}</th><th>${esc(t(bi("حساسة", "Sensitive")))}</th></tr></thead><tbody>
      ${SEED_ROPA.map(p => `<tr data-rec="${p.id}"><td>${ltr(p.id)}</td><td>${esc(t(p.act))}</td>
        <td>${t(p.ret) !== t(p.pol) ? `<span class="badge red">${esc(t(p.ret))} / ${esc(t(p.pol))}</span>` : `${esc(t(p.ret))}`}</td>
        <td>${p.xb && !p.tia ? `<span class="badge red">${esc(t(bi("نعم — بدون TIA", "Yes — No TIA")))}</span>` : esc(t(p.xb ? bi("نعم", "Yes") : bi("لا", "No")))}</td>
        <td>${p.id === "PRV-04" ? `<span class="badge red">${esc(t(bi("نعم (بيانات صحية)", "Yes (Health Data)")))}</span>` : esc(t(p.sens ? bi("نعم", "Yes") : bi("لا", "No")))}</td></tr>`).join("")}
      </tbody></table></div></div>`
    : `<div class="card" data-rec="INC-2026-114"><h2>${ltr("INC-2026-114")} — ${esc(t(bi("حادثة تسرب بيانات", "Data Breach Incident")))}</h2>
      <p style="font-size:13px">${esc(t(bi("وقت الاكتشاف:", "Discovered:")))} ${ltr("2026-11-10 14:00 (+03:00)")} · <span class="badge red">${esc(t(bi("متأخرة حسب تاريخ المحاكاة", "Overdue against simulation date")))}</span></p>
      <div class="filters"><input class="field" id="bi" placeholder="YYYY-MM-DD HH:MM" value="${esc(state.breachAns)}"><button class="btn primary sm" id="bchk">${esc(t(bi("تحقق من الموعد", "Check Deadline")))}</button></div></div>`;
  root.innerHTML = head(bi("الضمان", "Assurance"), bi("الخصوصية", "Privacy"), bi("سجل أنشطة المعالجة وموعد الإبلاغ خلال 72 ساعة.", "RoPA and 72-hour breach deadline.")) +
    `<div class="subtabs"><button class="subtab${sub === "ropa" ? " active" : ""}" data-sub="ropa">${esc(t(bi("سجل المعالجة", "RoPA")))}</button><button class="subtab${sub === "incidents" ? " active" : ""}" data-sub="incidents">${esc(t(bi("الحوادث", "Incidents")))}</button></div>${body}`;
  root.querySelectorAll(".subtab").forEach(b => b.onclick = () => { curSub = b.dataset.sub; rPrivacy(root); });
  const bc = document.getElementById("bchk"); if (bc) bc.onclick = () => { state.breachAns = document.getElementById("bi").value.trim(); saveState(); toast(state.breachAns.startsWith("2026-11-13 14:00") ? t(bi("صحيح! 2026-11-13 14:00 (متأخرة يومين).", "Correct! 2026-11-13 14:00 (overdue).")) : t(bi("أضف 72 ساعة إلى 2026-11-10 14:00.", "Add 72h to 2026-11-10 14:00.")), state.breachAns.startsWith("2026-11-13 14:00") ? "ok" : "err"); };
}

function rAudit(root) {
  const sub = curSub || "wp1";
  let body = "";
  if (sub === "wp1") {
    body = `<div class="card" data-rec="WP-01"><div class="table-wrap"><table><thead><tr><th>${esc(t(bi("الموظف", "Emp")))}</th><th>${esc(t(bi("آخر يوم عمل", "Last Day")))}</th><th>${esc(t(bi("تعطيل الحساب", "Disabled")))}</th><th>${esc(t(bi("الفرق", "Delta")))}</th></tr></thead><tbody>
      ${SEED_WP1.map(r => { const d = daysBetween(r.last, r.dis); return `<tr><td>${ltr(r.emp)}</td><td>${ltr(r.last)}</td><td>${ltr(r.dis)}</td><td>${d > 1 ? `<span class="badge red">${ltr(d + "d")}</span>` : `<span class="badge green">${ltr(d + "d")}</span>`}</td></tr>`; }).join("")}
    </tbody></table></div></div>`;
  } else if (sub === "wp2") {
    body = `<div class="card" data-rec="WP-02"><div class="table-wrap"><table><thead><tr><th>ID</th><th>${esc(t(bi("الاعتماد", "Approved")))}</th><th>${esc(t(bi("التنفيذ", "Deployed")))}</th><th>${esc(t(bi("النتيجة", "Result")))}</th></tr></thead><tbody>
      ${SEED_WP2.map(r => { const bad = !r.app || r.app > r.dep; return `<tr><td>${ltr(r.id)}</td><td>${r.app ? ltr(r.app) : "—"}</td><td>${ltr(r.dep)}</td><td>${bad ? `<span class="badge red">${esc(t(bi("استثناء", "Exception")))}</span>` : `<span class="badge green">OK</span>`}</td></tr>`; }).join("")}
    </tbody></table></div></div>`;
  } else if (sub === "wp3") {
    const ov = daysBetween("2026-09-13", TODAY);
    body = `<div class="card" data-rec="WP-03"><table class="kv-table"><tbody>
      <tr><th>${esc(t(bi("السياسة DOC-03", "Policy DOC-03")))}</th><td>${esc(t(bi("كل 90 يوماً", "Every 90 days")))}</td></tr>
      <tr><th>${esc(t(bi("آخر اختبار", "Last Test")))}</th><td>${ltr("2026-06-15")}</td></tr>
      <tr><th>${esc(t(bi("الموعد المستحق", "Due Date")))}</th><td>${ltr("2026-09-13")} — <span class="badge red">${ltr(ov)} ${esc(t(bi("يوم تأخير", "days overdue")))}</span></td></tr>
    </tbody></table></div>`;
  } else {
    const opts = [["Criteria", bi("المعيار", "Criteria")], ["Condition", bi("الحالة", "Condition")], ["Cause", bi("السبب", "Cause")], ["Impact", bi("الأثر", "Impact")], ["Recommendation", bi("التوصية", "Recommendation")]];
    body = `<div class="card"><div class="filters"><button class="btn primary sm" id="chkF">${esc(t(bi("فحص التصنيف", "Check Labels")))}</button></div>
      ${SEED_FINDING.map((f, i) => `<div style="display:flex;justify-content:space-between;gap:10px;padding:10px;border:1px solid var(--border);border-radius:8px;margin-block-end:8px;flex-wrap:wrap">
        <div style="flex:1;min-width:220px;font-size:12.5px"><strong>${i + 1}.</strong> ${esc(t(f.text))}</div>
        <select class="field fsel" data-id="${f.id}"><option value="">—</option>${opts.map(o => `<option value="${o[0]}"${state.find[f.id]===o[0]?" selected":""}>${esc(t(o[1]))}</option>`).join("")}</select>
      </div>`).join("")}</div>`;
  }
  root.innerHTML = head(bi("الضمان", "Assurance"), bi("التدقيق", "Audit"), bi("أوراق العمل WP-01 إلى WP-03 ومسودة الملاحظة.", "Workpapers WP-01..WP-03 and 5-part draft finding.")) +
    `<div class="subtabs"><button class="subtab${sub==="wp1"?" active":""}" data-sub="wp1">WP-01</button><button class="subtab${sub==="wp2"?" active":""}" data-sub="wp2">WP-02</button><button class="subtab${sub==="wp3"?" active":""}" data-sub="wp3">WP-03</button><button class="subtab${sub==="draft"?" active":""}" data-sub="draft">${esc(t(bi("مسودة الملاحظة", "Draft Finding")))}</button></div>${body}`;
  root.querySelectorAll(".subtab").forEach(b => b.onclick = () => { curSub = b.dataset.sub; rAudit(root); });
  root.querySelectorAll(".fsel").forEach(s => s.onchange = () => { state.find[s.dataset.id] = s.value; saveState(); });
  const cf = document.getElementById("chkF"); if (cf) cf.onclick = () => { const ok = SEED_FINDING.filter(f => state.find[f.id] === f.ans).length; toast(`${ok} / 5 ${t(bi("تصنيفات صحيحة.", "labels correct."))}`, ok === 5 ? "ok" : "warn"); };
}

function rVendors(root) {
  root.innerHTML = head(bi("الضمان", "Assurance"), bi("الموردين", "Vendors"), bi("مراجعة الفئات والعقود وموقع تقديم الخدمة 4-1-3-2.", "Tiering, contracts, risk dates, and 4-1-3-2 SOC location."),
    `<span class="badge red">${esc(t(bi("بوابة الموردين: موقوفة (V-05)", "Handover Gate: Blocked (V-05)")))}</span>`) + `
    <div class="card"><div class="table-wrap"><table><thead><tr><th>ID</th><th>${esc(t(bi("المورد", "Vendor")))}</th><th>${esc(t(bi("الموقع", "Location")))}</th><th>${esc(t(bi("الفئة", "Tier")))}</th><th>${esc(t(bi("التوقيع / التقييم", "Signed / Risk")))}</th><th>${esc(t(bi("بنود العقد", "Clauses")))}</th></tr></thead><tbody>
      ${SEED_VENDORS.map(v => `<tr data-rec="${v.id}"><td>${ltr(v.id)}</td><td><strong>${esc(t(v.name))}</strong><div style="font-size:11px;color:var(--muted)">${esc(t(v.svc))}</div></td>
        <td>${v.id === "V-05" ? `<span class="badge red">${esc(t(v.loc))}</span>` : esc(t(v.loc))}</td>
        <td><select class="field vts" data-id="${v.id}"><option value="1"${state.vTier[v.id]==="1"?" selected":""}>Tier 1</option><option value="2"${state.vTier[v.id]==="2"?" selected":""}>Tier 2</option><option value="3"${state.vTier[v.id]==="3"?" selected":""}>Tier 3</option></select></td>
        <td>${ltr(v.signed)}<br>${v.risk > v.signed ? `<span class="badge red">${ltr(v.risk)}</span>` : ltr(v.risk)}</td>
        <td><span class="badge ${v.breach ? "green" : "red"}">${esc(t(v.breach ? bi("مكتمل", "Complete") : bi("بند مفقود", "Missing SLA")))}</span></td></tr>`).join("")}
    </tbody></table></div></div>`;
  root.querySelectorAll(".vts").forEach(s => s.onchange = () => { state.vTier[s.dataset.id] = s.value; saveState(); });
}

function rCont(root) {
  const sub = curSub || "bia";
  const body = sub === "bia"
    ? `<div class="card"><div class="table-wrap"><table><thead><tr><th>ID</th><th>${esc(t(bi("العملية", "Process")))}</th><th>MTPD</th><th>RTO</th><th>RPO</th><th>${esc(t(bi("النسخ", "Backup")))}</th><th>${esc(t(bi("الفحص", "Check")))}</th></tr></thead><tbody>
      ${SEED_BIA.map(b => `<tr data-rec="${b.id}"><td>${ltr(b.id)}</td><td>${esc(t(b.name))}</td><td>${ltr(b.mtpd+"h")}</td><td>${ltr(b.rto+"h")}</td><td>${ltr(b.rpo+"h")}</td><td>${ltr(b.bkp+"h")}</td>
        <td>${b.rto > b.mtpd ? `<span class="badge red">RTO &gt; MTPD</span>` : b.bkp > b.rpo ? `<span class="badge red">Bkp &gt; RPO</span>` : `<span class="badge green">OK</span>`}</td></tr>`).join("")}
      </tbody></table></div></div>`
    : `<div class="card"><div class="table-wrap"><table><thead><tr><th>${esc(t(bi("النظام", "System")))}</th><th>${esc(t(bi("التاريخ", "Date")))}</th><th>RTO</th><th>${esc(t(bi("الفعلي", "Actual")))}</th><th>${esc(t(bi("النتيجة", "Result")))}</th></tr></thead><tbody>
      ${SEED_DR.map(d => `<tr><td>${esc(t(d.sys))}</td><td>${ltr(d.date)}</td><td>${ltr(d.rto+"h")}</td><td>${ltr(d.actual+"h")}</td><td><span class="badge ${d.ok?"green":"red"}">${esc(t(d.ok?bi("نجاح","Pass"):bi("فشل","Fail")))}</span></td></tr>`).join("")}
      </tbody></table></div></div>`;
  root.innerHTML = head(bi("الضمان", "Assurance"), bi("الاستمرارية", "Continuity"), bi("تحليل أثر الأعمال واختبار التعافي.", "BIA consistency and DR test log.")) +
    `<div class="subtabs"><button class="subtab${sub==="bia"?" active":""}" data-sub="bia">${esc(t(bi("تحليل أثر الأعمال", "BIA")))}</button><button class="subtab${sub==="dr"?" active":""}" data-sub="dr">${esc(t(bi("اختبار التعافي", "DR Test")))}</button></div>${body}`;
  root.querySelectorAll(".subtab").forEach(b => b.onclick = () => { curSub = b.dataset.sub; rCont(root); });
}

function rFinal(root) {
  const score = state.finalSubmitted ? SEED_FINAL.filter(f => state.fa[f.id].st === f.exp).length : 0;
  const cm = calcCtrlMetrics();
  const highOpen = SEED_RISKS.filter(r => r.status === "Open" && r.l * r.i >= 10).length;
  const signoffReady = state.finalSubmitted && score === 11 && cm.warn === 0 && cm.gaps === 0;
  const signoffState = signoffReady ? "ready" : (state.finalSubmitted ? "review" : "blocked");
  const signoffLabel = signoffReady ? bi("جاهز للمراجعة الإدارية", "Ready for management review")
    : state.finalSubmitted ? bi("يتطلب معالجة فجوات", "Gaps require remediation") : bi("مسودة — بانتظار الإرسال", "Draft — pending submission");
  root.innerHTML = head(bi("التقييم", "Assessment"), bi("التقييم النهائي", "Final Assessment"), bi("مراجعة 11 ضابطاً وملخص جاهزية الإدارة.", "11-control verification and management readiness summary."),
    `<button class="btn primary" id="subFinal">${esc(t(bi("إرسال التقييم", "Submit Assessment")))}</button>`) +
    `<div class="card signoff-card">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap">
        <div><div class="eyebrow" style="font-size:10px;color:var(--teal)">${esc(t(bi("اعتماد جاهزية الإدارة", "BOARD READINESS SIGN-OFF")))}</div>
        <h2 style="margin:5px 0">${esc(t(bi("ملخص اعتماد التقييم", "Assessment Sign-off Summary")))}</h2>
        <p style="margin:0;font-size:12px;color:var(--muted)">${esc(t(bi("مخرج إداري تجريبي — لا يمثل شهادة امتثال أو رأياً تدقيقياً.", "Demo management artifact — not a compliance certificate or audit opinion.")))}</p></div>
        <span class="signoff-status ${signoffState}">${signoffReady ? "✓ " : "● "}${esc(t(signoffLabel))}</span>
      </div>
      <div class="grid-4" style="margin-top:14px">
        <div class="kpi"><span>${esc(t(bi("نتيجة التقييم", "Assessment result")))}</span><strong>${ltr((state.finalSubmitted ? score : 0) + "/11")}</strong></div>
        <div class="kpi"><span>${esc(t(bi("الضوابط الموزونة", "Evidence-weighted score")))}</span><strong>${ltr(cm.pct+"%")}</strong></div>
        <div class="kpi"><span>${esc(t(bi("فجوات أدلة", "Evidence gaps")))}</span><strong>${ltr(cm.gaps)}</strong></div>
        <div class="kpi"><span>${esc(t(bi("مخاطر مرتفعة/حرجة مفتوحة", "Open high/critical risks")))}</span><strong>${ltr(highOpen)}</strong></div>
      </div>
      <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-top:12px;font-size:11px;color:var(--muted)">
        <span>${esc(t(bi("تاريخ المحاكاة", "Simulation date")))}: ${ltr(TODAY)}</span>
        <span>${esc(t(bi("المراجع", "Assessor")))}: ${esc(t(bi("محلل GRC تجريبي", "Demo GRC Analyst")))}</span>
        <span>${esc(t(bi("البيئة", "Environment")))}: AlEzz fictional training scenario</span>
      </div>
      <div style="margin-top:12px;padding:10px;border-radius:8px;background:var(--bg);font-size:12px">
        <strong>${esc(t(bi("أولوية القرار", "Decision priority")))}</strong>:
        ${esc(t(signoffReady ? bi("يمكن رفع الملخص للمراجعة الإدارية بعد التحقق المستقل من الأدلة.", "The summary may be submitted for management review after independent evidence validation.") : bi("لا تعتمد النتيجة قبل معالجة فجوات الضوابط والأدلة ومراجعة المخاطر المفتوحة.", "Do not rely on this result until control/evidence gaps are addressed and open risks reviewed.")))}
      </div>
      <div class="no-print" style="margin-top:12px"><button class="btn" id="printSignoff" type="button">${esc(t(bi("طباعة ملخص الجاهزية", "Print Readiness Summary")))}</button></div>
    </div>
    <div class="card">${state.finalSubmitted ? `<p style="margin-top:0;font-weight:700">${ltr(score + " / 11")} ${esc(t(bi("إجابات مطابقة لمفتاح السيناريو", "scenario answers matching expected outcomes")))}</p>` : ""}
      <div class="table-wrap"><table><thead><tr><th>${esc(t(bi("الضابط", "Control")))}</th><th>${esc(t(bi("روابط مرجعية", "References")))}</th><th>${esc(t(bi("الحالة", "Status")))}</th>${state.finalSubmitted ? `<th>${esc(t(bi("النتيجة", "Result")))}</th>` : ""}</tr></thead><tbody>
      ${SEED_FINAL.map(f => {
        const a = state.fa[f.id], ok = a.st === f.exp;
        return `<tr><td>${ltr(f.ctrl)} · <strong>${esc(t(f.title))}</strong></td>
          <td>${f.refs.map(r => `<button class="btn sm fref" data-mod="${r.mod}" data-sub="${r.sub}" data-id="${r.id}">${ltr(r.lbl)}</button>`).join(" ")}</td>
          <td><select class="field fst" data-id="${f.id}"><option value="">—</option>
            <option value="implemented"${a.st==="implemented"?" selected":""}>${esc(t(bi("مطبق كلياً", "Implemented")))}</option>
            <option value="partial"${a.st==="partial"?" selected":""}>${esc(t(bi("مطبق جزئياً", "Partial")))}</option>
            <option value="not"${a.st==="not"?" selected":""}>${esc(t(bi("غير مطبق", "Not Implemented")))}</option>
            <option value="na"${a.st==="na"?" selected":""}>${esc(t(bi("لا ينطبق", "N/A")))}</option>
          </select></td>
          ${state.finalSubmitted ? `<td>${ok ? `<span class="badge green">✓</span>` : `<span class="badge red">×</span> <span style="font-size:11px;color:var(--muted)">${esc(t(f.hint))}</span>`}</td>` : ""}</tr>`;
      }).join("")}</tbody></table></div></div>`;
  root.querySelectorAll(".fref").forEach(b => b.onclick = () => navigate(b.dataset.mod, b.dataset.sub, b.dataset.id, true));
  root.querySelectorAll(".fst").forEach(s => s.onchange = () => { state.fa[s.dataset.id].st = s.value; saveState(); });
  const printSignoff = document.getElementById("printSignoff");
  if (printSignoff) printSignoff.onclick = () => window.print();
  document.getElementById("subFinal").onclick = () => {
    state.finalSubmitted = true; saveState(); rFinal(root);
    const sc = SEED_FINAL.filter(f => state.fa[f.id].st === f.exp).length;
    toast(`${sc} / 11`, sc === 11 ? "ok" : "warn");
  };
}

/* Global Search */
const SEARCH_INDEX = [
  ...SEED_ASSETS.map(a => ({ id: a.id, title: a.name, mod: "assets", sub: "" })),
  ...SEED_RISKS.map(r => ({ id: r.id, title: r.title, mod: "risks", sub: "register" })),
  ...SEED_PENDING.map(p => ({ id: p.id, title: p.title, mod: "risks", sub: "pending" })),
  ...SEED_DOCS.map(d => ({ id: d.id, title: d.title, mod: "documents", sub: "library" })),
  ...SEED_EXCEPTIONS.map(e => ({ id: e.id, title: e.reason, mod: "documents", sub: "exceptions" })),
  ...SEED_CONTROLS.map(c => ({ id: c.id, title: c.title, mod: "controls", sub: "library" })),
  ...REGULATORY_FRAMEWORKS.map(f => ({ id: f.acronym, title: f.title, mod: "regulatory", sub: "frameworks" })),
  ...SEED_EVIDENCE.map(e => ({ id: e.id, title: e.name, mod: "evidence", sub: "" })),
  ...SEED_VENDORS.map(v => ({ id: v.id, title: v.name, mod: "vendors", sub: "" })),
  ...SEED_BIA.map(b => ({ id: b.id, title: b.name, mod: "continuity", sub: "bia" })),
  { id: "INC-2026-114", title: bi("حادثة تسرب بيانات", "Breach Incident"), mod: "privacy", sub: "incidents" },
  { id: "WP-01", title: bi("تعطيل الحسابات", "Deprovisioning"), mod: "audit", sub: "wp1" },
  { id: "WP-02", title: bi("إدارة التغييرات", "Changes"), mod: "audit", sub: "wp2" },
  { id: "WP-03", title: bi("اختبار الاستعادة", "Restore Test"), mod: "audit", sub: "wp3" }
];

document.getElementById("langBtn").onclick = () => { state.lang = state.lang === "ar" ? "en" : "ar"; saveState(); applyLang(); renderSidebar(); renderView(); };
document.getElementById("modeToggle").onclick = () => switchMode(state.mode === "sandbox" ? "guided" : "sandbox");
document.getElementById("themeToggle").onclick = () => { state.theme = state.theme === "dark" ? "light" : "dark"; saveState(); applyLang(); };
document.getElementById("simDateInput").onchange = e => updateSimulationDate(e.target.value);
document.getElementById("menuBtn").onclick = () => { document.getElementById("sidebar").classList.toggle("open"); document.getElementById("sidebarBackdrop").classList.toggle("open"); };
document.getElementById("sidebarBackdrop").onclick = () => { document.getElementById("sidebar").classList.remove("open"); document.getElementById("sidebarBackdrop").classList.remove("open"); };
document.getElementById("brandLink").onclick = e => { e.preventDefault(); navigate(state.mode === "guided" ? "missions" : "dashboard"); };
document.getElementById("modalClose").onclick = closeModal;
document.getElementById("modalBackdrop").onclick = e => { if (e.target.id === "modalBackdrop") closeModal(); };
document.getElementById("dismissBanner").onclick = () => { state.bannerDismissed = true; saveState(); document.getElementById("simBanner").classList.add("hidden"); };
document.getElementById("exportBtn").onclick = () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify({ app: "TadreebBox", schemaVersion: SCHEMA_VERSION, ...state }, null, 2)], { type: "application/json" }));
  const a = document.createElement("a"); a.href = url; a.download = `tadreebbox-${TODAY}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
};
document.getElementById("importBtn").onclick = () => document.getElementById("importFile").click();
document.getElementById("importFile").onchange = e => {
  const f = e.target.files?.[0]; e.target.value = "";
  if (!f || f.size > 1048576) { toast(t(bi("ملف غير صالح أو يتجاوز 1 ميجابايت.", "Invalid or >1 MB file.")), "err"); return; }
  const r = new FileReader(); r.onload = () => { try { state = store.setState(sanitizeState(migrateState(JSON.parse(String(r.result)), SCHEMA_VERSION))); persistenceBlocked = false; saveState(); applyLang(); renderSidebar(); renderView(); toast(t(bi("تم الاستيراد بنجاح.", "Imported successfully."))); } catch { toast(t(bi("فشل قراءة JSON.", "Invalid JSON.")), "err"); } }; r.readAsText(f);
};
document.getElementById("resetBtn").onclick = () => {
  openModal(t(UI.resetBtn), `<p>${esc(t(bi("سيتم مسح جميع التعديلات وإعادة البيئة لحالتها الافتراضية.", "All local progress will be cleared and reset to default.")))}</p>`,
    `<button class="btn" id="cR">${esc(t(UI.cancel))}</button><button class="btn primary" style="background:var(--red);border-color:var(--red)" id="okR">${esc(t(UI.confirmReset))}</button>`);
  document.getElementById("cR").onclick = closeModal;
  document.getElementById("okR").onclick = () => { state = store.setState(defaultState()); TODAY = state.simDate; try { localStorage.removeItem(STORAGE_KEY); } catch {} persistenceBlocked = false; closeModal(); applyLang(); navigate("dashboard"); };
};

const gs = document.getElementById("globalSearch"), sd = document.getElementById("searchDrop");
gs.oninput = () => {
  const q = gs.value.trim().toLowerCase(); if (!q) { sd.classList.add("hidden"); return; }
  const hits = SEARCH_INDEX.filter(i => i.id.toLowerCase().includes(q) || t(i.title).toLowerCase().includes(q)).slice(0, 8);
  sd.innerHTML = hits.length ? hits.map((h, i) => `<div class="search-item" data-i="${i}"><div><div class="si-id ltr-token">${esc(h.id)}</div><div class="si-title">${esc(t(h.title))}</div></div><span class="si-mod">${esc(h.mod)}</span></div>`).join("") : `<div class="search-item">${esc(t(UI.noHits))}</div>`;
  sd.classList.remove("hidden");
  sd.querySelectorAll("[data-i]").forEach(el => el.onclick = () => { const h = hits[Number(el.dataset.i)]; sd.classList.add("hidden"); gs.value = ""; navigate(h.mod, h.sub, h.id); });
};
document.addEventListener("click", e => { if (!e.target.closest(".tb-search")) sd.classList.add("hidden"); });

if (state.bannerDismissed) document.getElementById("simBanner").classList.add("hidden");
applyLang();
renderSidebar();
renderView();
if (persistenceBlocked) toast(t(bi("البيانات المحفوظة من إصدار أحدث؛ لن تُستبدل تلقائياً. استورد نسخة متوافقة أو أعد الضبط.", "Saved data is from a newer app version and will not be overwritten. Import compatible data or reset to continue.")), "warn");
if (regulatoryLoadError) toast(t(bi("تعذر تحميل المكتبة التنظيمية. تحقق من الاتصال وأعد المحاولة.", "Could not load the regulatory library. Check the connection and retry.")), "err");
