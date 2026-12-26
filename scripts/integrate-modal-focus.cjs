const fs=require('node:fs');
for(const name of ['GlassDialog','GlassDrawer']) {
  const path=`apps/web/src/components/${name}.tsx`;
  let s=fs.readFileSync(path,'utf8').replaceAll('\r\n','\n');
  s=s.replace("import { useEffect, type ReactNode } from 'react';", "import { useId, type ReactNode } from 'react';\nimport { useModalFocus } from './useModalFocus';");
  const start=s.indexOf('  useEffect(() => {'),end=s.indexOf('\n\n  if (!open)',start);
  s=s.slice(0,start)+'  const ref = useModalFocus(open, onClose);\n  const titleId = useId();'+s.slice(end);
  s=s.replace('        role="dialog"','        ref={ref}\n        tabIndex={-1}\n        role="dialog"');
  if(name==='GlassDialog') s=s.replace('aria-labelledby="peryton-dialog-title"','aria-labelledby={titleId}').replace('id="peryton-dialog-title"','id={titleId}');
  else s=s.replace('aria-label={title}','aria-labelledby={titleId}').replace('<h2 className={styles.title}>','<h2 id={titleId} className={styles.title}>').replace('<aside','<div').replace('</aside>','</div>');
  fs.writeFileSync(path,s);
}
