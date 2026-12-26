const fs=require('node:fs');
const path='apps/web/src/pages/WorkflowPage.tsx';
let s=fs.readFileSync(path,'utf8').replaceAll('\r\n','\n');
for(const name of ['CheckCircle','CloudArrowUp','FileText','Trash','ArrowSquareOut']) s=s.replace(`  ${name},\n`,'');
s=s.replace('ApiRequestError, clientsApi, downloadPdf, projectsApi','ApiRequestError, clientsApi, projectsApi');
for(const name of ['DOC_TYPES','buildDocTemplate','DeploymentEnvironment','DocumentStatus','DocumentType','Milestone','ProjectDeployment','ProjectDocument','Task','TaskPriority','TaskStatus']) s=s.replace(`  ${name},\n`,'');
s=s.replace("type DetailTab = 'milestones' | 'tasks' | 'deployments' | 'documents';", "import { ProjectControls } from '../components/ProjectControls';\nimport { useSearchParams } from 'react-router-dom';");
s=s.replace('export function WorkflowPage() {','export function WorkflowPage() {\n  const [search] = useSearchParams();');
let start=s.indexOf("  const [tab, setTab]"),end=s.indexOf('  useEffect(() =>',start);
s=s.slice(0,start)+s.slice(end);
s=s.replace('        if (cList.length > 0) setClientId(cList[0].id);', `        const customer = cList.find(c => c.id === search.get('client')) ?? cList[0];
        if (customer) { setClientId(customer.id); setCurrency(customer.currency ?? 'USD'); }
        const requested = pList.find(p => p.id === search.get('project'));
        if (requested) setSelected(requested);
        if (search.get('create') === '1') setShowCreate(true);`);
start=s.indexOf('  const openProject =');end=s.indexOf('  const handleCreateProject',start);
s=s.slice(0,start)+'  const openProject = (proj: Project) => setSelected(proj);\n\n'+s.slice(end);
start=s.indexOf('  const handleAddMilestone');end=s.indexOf('  const filtered',start);
s=s.slice(0,start)+s.slice(end);
start=s.indexOf('        {selected && (',s.indexOf('<GlassDrawer'));end=s.indexOf('      </GlassDrawer>',start);
s=s.slice(0,start)+`        {selected && <ProjectControls key={selected.id} project={selected} initialTab={search.get('tab') === 'tasks' ? 'tasks' : search.get('tab') === 'documents' ? 'documents' : 'milestones'} />}\n`+s.slice(end);
// Errors must remain visible when an editing dialog is open.
s=s.replace('<form onSubmit={handleEditProject} className={styles.formStack}>','<form onSubmit={handleEditProject} className={styles.formStack}>\n          {error && <p role="alert" className={shared.errorBanner}>{error}</p>}');
fs.writeFileSync(path,s);
