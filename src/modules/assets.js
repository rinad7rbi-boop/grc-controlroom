/**
 * Asset inventory view.
 *
 * This module is deliberately DOM-agnostic: the app supplies its translation,
 * escaping, direction-aware token, and page-header helpers. Event wiring stays
 * in the application shell.
 */

export function isAssetDefective(asset, translate) {
  const recordedCriticality = Math.max(asset.c, asset.i, asset.a);
  return !translate(asset.owner) || asset.rec < recordedCriticality;
}

export function selectAssetRows(assets, issuesOnly, translate) {
  return assets.filter(asset => !issuesOnly || isAssetDefective(asset, translate));
}

export function renderAssetsView({ assets, issuesOnly, t, bi, esc, ltr, head }) {
  const rows = selectAssetRows(assets, issuesOnly, t);

  return head(
    bi("المخاطر والأصول", "Risk & Assets"),
    bi("الأصول", "Assets"),
    bi(
      "مراجعة الملكية والتصنيف وحساب الأهمية = max(C, I, A).",
      "Audit ownership, classification, and criticality = max(C, I, A)."
    )
  ) + `
    <div class="card">
      <div class="filters"><label style="display:flex;align-items:center;gap:6px;font-size:12.5px;font-weight:600"><input type="checkbox" id="aIss"${issuesOnly ? " checked" : ""}> ${esc(t(bi("إظهار الأخطاء فقط", "Show Defects Only")))}</label></div>
      <div class="table-wrap"><table>
        <thead><tr><th>ID</th><th>${esc(t(bi("الأصل", "Asset")))}</th><th>${esc(t(bi("النوع", "Type")))}</th><th>${esc(t(bi("المالك", "Owner")))}</th><th>${esc(t(bi("التصنيف", "Class")))}</th><th>C/I/A</th><th>${esc(t(bi("المسجلة", "Recorded")))}</th><th>${esc(t(bi("الفحص", "Check")))}</th></tr></thead>
        <tbody>${rows.map(asset => {
          const maxCriticality = Math.max(asset.c, asset.i, asset.a);
          const unowned = !t(asset.owner);
          const badRecordedCriticality = asset.rec < maxCriticality;

          return `<tr data-rec="${esc(asset.id)}">
            <td>${ltr(asset.id)}</td><td><strong>${esc(t(asset.name))}</strong></td><td><span class="badge slate">${esc(t(asset.type))}</span></td>
            <td>${unowned ? `<span class="badge red">${esc(t(bi("فارغ", "Empty")))}</span>` : esc(t(asset.owner))}</td>
            <td>${esc(t(asset.cls))}</td><td>${ltr(`${asset.c}/${asset.i}/${asset.a}`)}</td><td>${ltr(asset.rec)}</td>
            <td>${badRecordedCriticality ? `<span class="badge red">${esc(t(bi("خطأ", "Mismatch")))} (=${maxCriticality})</span>` : `<span class="badge green">${esc(t(bi("سليم", "OK")))}</span>`}</td>
          </tr>`;
        }).join("")}</tbody>
      </table></div>
    </div>`;
}
