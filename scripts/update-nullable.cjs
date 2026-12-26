const fs = require('node:fs');
function update(file, entries) {
  let text = fs.readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
  for (const [dto, fn, fields] of entries) {
    const start = text.indexOf(`pub struct ${dto} {`), end = text.indexOf('\n}', start);
    let struct = text.slice(start, end);
    for (const field of fields) {
      struct = struct.replace(new RegExp(`pub ${field}: Option<([^>]+)>,`),
        `#[serde(default, deserialize_with = "crate::patch::nullable")]\n    pub ${field}: Option<Option<$1>>,`);
    }
    text = text.slice(0, start) + struct + text.slice(end);
    const fstart = text.indexOf(`pub async fn ${fn}(`);
    let fend = text.indexOf('\npub async fn ', fstart + 1); if (fend < 0) fend = text.length;
    let body = text.slice(fstart, fend);
    let index = Math.max(...[...body.matchAll(/\$(\d+)/g)].map(m => Number(m[1])));
    const flags = [];
    for (const field of fields) {
      const pattern = new RegExp(`${field} = COALESCE\\(\\$(\\d+), ${field}\\)`);
      if (!pattern.test(body)) throw new Error(`Missing ${fn}.${field}`);
      body = body.replace(pattern, `${field} = CASE WHEN $${++index} THEN $$$1 ELSE ${field} END`);
      flags.push(`    .bind(payload.${field}.is_some())`);
      body = body.replace(`.bind(payload.${field})`, `.bind(payload.${field}.clone().flatten())`);
      body = body.replace(`.bind(payload.${field}.map(`, `.bind(payload.${field}.clone().flatten().map(`);
    }
    const fetch = body.indexOf('    .fetch_');
    // Insert flags at the UPDATE query's fetch, not an earlier lookup.
    const updateStart = body.indexOf('"UPDATE ');
    const pos = body.indexOf('    .fetch_', Math.max(fetch, updateStart));
    body = body.slice(0, pos) + flags.join('\n') + '\n' + body.slice(pos);
    text = text.slice(0, fstart) + body + text.slice(fend);
  }
  fs.writeFileSync(file, text);
}
update('apps/api/src/routes/clients.rs', [['UpdateClientRequest','update_client', ['company','phone','timezone','currency','billing_address','internal_notes']]]);
update('apps/api/src/routes/settings.rs', [['UpdateSettingsRequest','update_settings', ['business_address','tax_label','tax_id','default_terms_markdown']]]);
update('apps/api/src/routes/projects.rs', [
 ['UpdateProjectRequest','update_project',['repo_url','live_url','deadline']],
 ['UpdateMilestoneRequest','update_milestone',['description','due_date']],
 ['UpdateTaskRequest','update_task',['milestone_id']],
 ['UpdateDeploymentRequest','update_deployment',['deploy_url','branch','region','version_tag','credential_id','notes','last_deployed_at']],
]);
update('apps/api/src/routes/invoices.rs', [['UpdateInvoiceRequest','update_invoice',['issued_at','due_at']]]);
