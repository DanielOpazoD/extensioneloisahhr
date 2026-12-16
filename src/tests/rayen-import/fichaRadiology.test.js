// @vitest-environment jsdom
import {afterEach, expect, it, vi} from 'vitest';
import '../../../extension/ficha/hhr-ficha-radiology.js';

const el = (tag,text='',className='') => Object.assign(document.createElement(tag),{textContent:text,className});
function button(text,click,title) {
  const node = el('button',text);
  node.title = title || text;
  node.addEventListener('click',click);
  return node;
}
const a = {id:'a',name:'TAC A',date:'02-01-2026',text:true};
const b = {id:'b',name:'TAC B',date:'01-01-2026',pdf:true};
const index = (studies,run='DEMO') => ({studies,patient:{run}});
function mount() {
  const consult = vi.fn(), open = vi.fn(), link = vi.fn(), current = vi.fn(() => true);
  const {panel,refresh} = HhrFichaRadiology.history({current,consult,open,link,el,button});
  document.body.append(panel);
  const host = panel.querySelector('.hhr-scan-list');
  const root = host.shadowRoot || host;
  const rows = () => [...root.querySelectorAll('.hhr-scan-row')];
  const reload = () => panel.querySelector('.hhr-scan-head button').click();
  return {consult,open,link,current,refresh,rows,reload,root,host};
}
afterEach(() => { document.body.replaceChildren(); vi.restoreAllMocks(); });

it.each([true,false])('reuses a study with the refreshed index and capabilities (isolated=%s)',async isolated => {
  if (!isolated) vi.spyOn(Element.prototype,'attachShadow').mockImplementation(() => { throw Error(); });
  const {consult,open,refresh,rows,reload,host} = mount();
  expect(!!host.shadowRoot).toBe(isolated);
  const next = index([b,{...a,date:'03-01-2026',pdf:true}]);
  let finish;
  consult.mockResolvedValueOnce(index([a,b])).mockImplementationOnce(() => new Promise(resolve => { finish=resolve; }));
  await refresh();
  const [first,second] = rows();
  reload();
  reload();
  first.click();
  expect(open).not.toHaveBeenCalled();
  expect(consult.mock.calls).toEqual([['mmrad-list'],['mmrad-list']]);
  finish(next);
  await vi.waitFor(() => expect(rows()[1]).toBe(first));
  expect(rows()[0]).toBe(second);
  expect(first.getAttribute('aria-label')).toContain('03-01-2026');
  first.click();
  expect(open).toHaveBeenCalledWith(next,1);
  consult.mockResolvedValueOnce(index([b]));
  reload();
  await vi.waitFor(() => expect(rows()).toHaveLength(1));
  first.click();
  expect(open).toHaveBeenCalledTimes(1);
});

it('invalidates controls on access change, even if the same study returns, and rejects late responses',async () => {
  const {consult,open,current,refresh,rows,reload} = mount();
  let finish;
  consult.mockResolvedValueOnce(index([a])).mockImplementationOnce(() => new Promise(resolve => { finish=resolve; }))
    .mockResolvedValueOnce(index([a]));
  await refresh();
  const old = rows()[0];
  reload();
  await refresh(false);
  expect(rows()).toHaveLength(0);
  await refresh();
  finish(index([b]));
  await Promise.resolve();
  expect(rows()[0]).not.toBe(old);
  expect(rows()[0].title).toContain(a.name);
  old.click();
  current.mockReturnValue(false);
  rows()[0].click();
  expect(open).not.toHaveBeenCalled();
});

it('discards the previous list on failed reload, offers retry and invalidates a stale link',async () => {
  const {consult,refresh,rows,reload,root,link} = mount();
  consult.mockResolvedValueOnce(index([a])).mockRejectedValueOnce(Error())
    .mockResolvedValueOnce({link:true}).mockResolvedValueOnce(index([]));
  await refresh();
  reload();
  await vi.waitFor(() => expect(rows()).toHaveLength(0));
  root.querySelector('button').click();
  await vi.waitFor(() => expect(root.querySelector('button')?.textContent).toBe('Vincular HHR'));
  const old = root.querySelector('button');
  await refresh();
  old.click();
  expect(link).not.toHaveBeenCalled();
  expect(root.querySelector('[role=status]').textContent).toContain('Sin informes');
});
