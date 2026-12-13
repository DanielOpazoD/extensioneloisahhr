// The document_start styles must work before the deferred worklist or ficha bundle exists.
import assert from 'node:assert/strict';

const reports = ['Historial hospitalizaciones paciente', 'Informe Alta Médica', 'Informe Alta de Enfermería',
  'Reporte de cuidados farmacológicos y otros', 'Informe de prestaciones'];

export const reportsFixture = `<!doctype html><html lang="es"><meta charset="utf-8"><style>
  body { margin:0; background:#f1f1f1; font:16px Arial; }
  header { position:fixed; inset:0 0 auto; height:65px; background:#107f74; }
  main { margin-top:30px; padding:32px; }
  .MuiTabs-root { overflow:hidden; min-height:48px; }
  [role=tablist],.MuiStack-root { display:flex; }
  .MuiTab-root { min-height:48px; font:14px Arial; margin-right:16px; border:0; }
  .MuiCard-root { margin-top:16px; }
  .MuiCardContent-root { padding:16px; }
  .MuiStack-root { gap:16px; }
  .MuiPaper-root { background:white; border-radius:12px; }
  .MuiInputBase-root, .MuiButton-root { min-height:40px; font:16px Arial; display:flex; align-items:center; }
  .MuiInputBase-root { outline:1px solid #bed0cc; padding-inline:12px; }
  .MuiButton-root { height:40px; text-transform:uppercase; }
  .MuiMenuItem-root, .MuiTypography-body1 { font:16px Arial; }
  .MuiMenuItem-root { min-height:36px; }
</style><body><header id="menu-app-bar-element" class="MuiAppBar-root"></header>
<main class="MuiBox-root"><div class="MuiBox-root"><div class="MuiTabs-root"><div class="MuiTabs-scroller">
<div role="tablist">${reports.map((name,i)=>`<button class="MuiTab-root" role="tab" aria-selected="${!i}">${name}</button>`).join('')}</div>
</div></div></div><div role="tabpanel"><div class="MuiPaper-root MuiCard-root"><div class="MuiCardContent-root"><div class="MuiStack-root">
<div class="MuiFormControl-root" style="width:350px"><div class="MuiInputBase-root MuiOutlinedInput-root">Tipo de documento</div></div>
<div class="MuiFormControl-root" style="width:210px"><div class="MuiInputBase-root MuiOutlinedInput-root">Número de documento</div></div>
<button class="MuiButtonBase-root MuiButton-root MuiButton-contained">Buscar</button></div></div></div></div></main></body></html>`;

export async function verifyDashboard(context, origin) {
  const page = await context.newPage();
  try {
    await page.route(origin + '/dashboard/reports', route => route.fulfill({contentType:'text/html',body:reportsFixture}));
    await page.addInitScript(() => {
      const first = () => {
        const field = document.querySelector('main .MuiInputBase-root');
        if (!field) return requestAnimationFrame(first);
        window.firstFieldSize = getComputedStyle(field).fontSize;
      };
      requestAnimationFrame(first);
    });
    await page.goto(origin + '/dashboard/reports');
    await page.waitForFunction(() => window.firstFieldSize);
    assert.equal(await page.evaluate(() => window.firstFieldSize), '13px');
    assert.ok(await page.evaluate(() => getComputedStyle(document.body).backgroundColor ===
      getComputedStyle(document.querySelector('main')).backgroundColor));
    await page.locator('#hhr-clinical-operations-bar').waitFor({state:'attached'});
    for (const width of [1488, 1024, 768, 390]) {
      await page.setViewportSize({ width, height: 810 });
      const boxes = await page.getByRole('tab').evaluateAll(tabs=>tabs.map(t=>t.getBoundingClientRect().toJSON()));
      assert.equal(boxes.length, reports.length);
      assert.ok(boxes.every(b=>b.top >= 65 && b.right <= width && b.height >= 28 && b.width > 0));
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
      const bar = await page.locator('#hhr-clinical-operations-bar').boundingBox();
      if (bar) assert.ok(boxes.every(b=>bar.y + bar.height <= b.top || bar.y >= b.bottom));
      assert.equal((await page.locator('main .MuiButton-root').boundingBox()).height,
        (await page.locator('main .MuiInputBase-root').first().boundingBox()).height);
    }
    // Include MUI's inline transition, which takes priority over regular stylesheet declarations.
    for (const motion of ['no-preference','reduce']) {
      await page.emulateMedia({reducedMotion:motion});
      const frames = await page.evaluate(async () => {
        const portal = document.createElement('div');
        portal.className = 'MuiPopover-root MuiMenu-root';
        portal.innerHTML = '<div class="MuiPaper-root MuiMenu-paper MuiPopover-paper" style="transition:opacity 339ms, transform 226ms">' +
          '<ul role="listbox" class="MuiMenu-list"><li class="MuiMenuItem-root" role="option">Documento</li></ul></div>' +
          '<div class="MuiPopper-root" style="transform:translate(10px,20px)">' +
          '<div class="MuiPaper-root" style="transition:opacity 270ms,transform 180ms;transform:scale(0.75,0.5625)">' +
          '<ul role="menu"><li role="menuitem"><span class="MuiListItemText-primary">Opciones</span></li>' +
          '<li role="menuitem"><div class="MuiStack-root"><p class="MuiTypography-body1">Detalle</p></div></li></ul></div></div>';
        const tip = document.createElement('div');
        tip.className = 'MuiTooltip-popper MuiPopper-root';
        tip.style.transform = 'translate(8px,12px)';
        tip.innerHTML = '<div class="MuiTooltip-tooltip" style="transform:scale(0.75,0.5625);transition:opacity 250ms,transform 175ms">' +
          '<p class="MuiTypography-root MuiTypography-body1">Historial</p></div>';
        document.body.append(portal, tip);
        const label = getComputedStyle(tip.firstElementChild);
        const text = getComputedStyle(tip.querySelector('p'));
        const look = selector => getComputedStyle(portal.querySelector(selector));
        const read = () => [look('.MuiPopover-paper').transitionDuration,look('[role=option]').fontSize,
          look('.MuiListItemText-primary').fontSize,look('.MuiPopover-paper').borderRadius,look('.MuiTypography-body1').fontSize,
          look('.MuiPopper-root').transform,look('.MuiPopper-root > div').transitionDuration,look('.MuiPopper-root > div').transform,
          look('.MuiPopover-paper').transform, getComputedStyle(tip).transform, label.transform, label.transitionDuration,
          label.animationName, text.fontSize === label.fontSize];
        const first = read();
        // A cascading menu may use Popover without the MuiMenu class.
        const paper = portal.querySelector('.MuiMenu-paper');
        paper.classList.remove('MuiMenu-paper');
        paper.style.transform = 'scale(0.75, 0.5625)';
        await new Promise(requestAnimationFrame);
        const next = read();
        // MUI can animate the list itself instead of the paper around it.
        const list = portal.querySelector('.MuiPopper-root ul');
        list.style.cssText = 'transform:scale(0.75,0.5625);transition:opacity 270ms,transform 180ms';
        const nested = ['menu','listbox'].map(role => {
          list.setAttribute('role', role);
          for (const item of list.children) item.setAttribute('role', role === 'menu' ? 'menuitem' : 'option');
          const style = getComputedStyle(list);
          return [style.transform,style.transitionDuration,getComputedStyle(list.querySelector('p')).fontSize];
        });
        portal.remove();
        tip.remove();
        return [first,next,nested];
      });
      const duration = motion === 'reduce' ? '0s' : '0.12s';
      assert.deepEqual(frames[0], [duration,'13px','13px','8px','13px','matrix(1, 0, 0, 1, 10, 20)',duration,'none','none',
        'matrix(1, 0, 0, 1, 8, 12)','none',duration,'none',true]);
      assert.deepEqual(frames[1],frames[0]);
      for (const nested of frames[2]) assert.deepEqual(nested,['none',duration,'13px']);
    }
    // A drawer can outlive a route and be reopened before a worklist has any rows.
    const rail = await page.evaluate(async () => {
      const drawer = document.createElement('div');
      drawer.className = 'MuiDrawer-root MuiDrawer-anchorLeft';
      drawer.innerHTML = '<div class="MuiDrawer-paper" role="dialog" style="transition:transform 225ms">' +
        '<ul class="MuiList-root"><li class="MuiListItem-root"><div class="MuiListItemButton-root">' +
        '<span class="MuiListItemText-primary">Informes</span></div></li></ul></div>';
      const frames = [];
      for (const route of ['encounter-list','encounter-list-nurse','care-plan-execute','reports']) {
        history.pushState({},'', '/dashboard/'+route);
        document.body.append(drawer);
        await new Promise(requestAnimationFrame);
        const panel = getComputedStyle(drawer.firstElementChild);
        frames.push([panel.width,panel.transitionDuration,getComputedStyle(drawer.querySelector('span')).fontSize]);
        drawer.remove();
      }
      return frames;
    });
    for (const frame of rail) assert.deepEqual(frame,['270px','0s','13px']);
    // The same drawer remains open while React remounts its rows (DEC-117).
    const row = '<li class="MuiListItem-root"><div class="MuiListItemButton-root" role="button">' +
      '<span class="MuiTypography-root MuiTypography-body1">Gestión de cuidados</span></div></li>';
    const positions = await page.evaluate(async row => {
      const drawer = document.createElement('div');
      drawer.className = 'MuiDrawer-root MuiDrawer-anchorLeft';
      drawer.innerHTML = '<div class="MuiDrawer-paper" role="dialog"><ul class="MuiList-root">' + row + '</ul></div>';
      const list = drawer.querySelector('ul');
      const measure = () => {
        const label = list.querySelector('span');
        return [getComputedStyle(label).fontSize,label.parentNode.offsetHeight,
          Math.round(label.getBoundingClientRect().left - list.getBoundingClientRect().left)];
      };
      document.body.append(drawer);
      const samples = [measure()];
      const frame = () => new Promise(requestAnimationFrame);
      for (let i=0; i<90 && !list.querySelector('[data-hhr-menu-icon]'); i++) await frame();
      if (!list.querySelector('[data-hhr-menu-icon]')) throw Error('No se presentó el menú lateral');
      samples.push(measure());
      list.innerHTML = row;
      samples.push(measure());
      drawer.remove();
      return samples;
    },row);
    for (const sample of positions) assert.deepEqual(sample,['13px',36,44]);
    const sequence = await page.evaluate(() => {
      const size = () => getComputedStyle(document.querySelector('main .MuiInputBase-root')).fontSize;
      history.pushState({},'', '/dashboard/care-plan-execute');
      const care = size();
      document.querySelector('main').replaceWith(document.querySelector('main').cloneNode(true));
      const replacement = size();
      history.replaceState({},'', '/dashboard/unrelated');
      return [care, replacement, size()];
    });
    assert.deepEqual(sequence,['13px','13px','16px']);
  } finally { await page.close(); }
}
