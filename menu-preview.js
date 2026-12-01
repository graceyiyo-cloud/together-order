const byId = id => document.getElementById(id);
const toggle = byId('menu-toggle');
const panel = byId('menu-panel');
const template = byId('menu-item-template');
let groupURL = '', names = [], ownerHash = '', views = [];

function release() {
  for (const view of views) {
    view.controller.abort();
    view.render?.cancel();
    view.loading?.destroy().catch(()=>{});
    if (view.objectURL) URL.revokeObjectURL(view.objectURL);
  }
  views = [];
  panel.replaceChildren();
}

function fail(view) {
  if (view.controller.signal.aborted) return;
  view.status.textContent = '無法載入菜單，請收合後再試一次。';
  view.pages.hidden = true;
}

async function drawPage(view, number) {
  const revision = ++view.sequence;
  view.render?.cancel();
  view.page = number;
  view.prev.disabled = number <= 1;
  view.next.disabled = number >= view.pdf.numPages;
  view.pageLabel.textContent = number + ' / ' + view.pdf.numPages;
  view.pages.hidden = view.pdf.numPages === 1;
  try {
    const page = await view.pdf.getPage(number);
    if (view.controller.signal.aborted || view.sequence !== revision) return;
    const unit = page.getViewport({scale:1});
    const width = view.content.clientWidth || Math.min(window.innerWidth, 900);
    const scale = Math.min(width * Math.min(devicePixelRatio || 1, 2) / unit.width, 4096 / Math.max(unit.width, unit.height));
    const viewport = page.getViewport({scale});
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1,Math.ceil(viewport.width));
    canvas.height = Math.max(1,Math.ceil(viewport.height));
    canvas.style.width = width + 'px';
    canvas.setAttribute('role','img');
    canvas.setAttribute('aria-label',view.name + '，第 ' + number + ' 頁');
    const task = page.render({canvas,viewport});
    view.render = task;
    await task.promise;
    if (view.controller.signal.aborted || view.sequence !== revision) return;
    view.content.replaceChildren(canvas);
    view.status.textContent = '';
  } catch {
    if (view.sequence === revision) fail(view);
  }
}

async function load(view) {
  const signal = view.controller.signal;
  try {
    const response = await fetch(view.url,{signal});
    if (!response.ok) throw Error();
    const blob = await response.blob();
    if (signal.aborted) return;
    if (blob.type.startsWith('image/')) {
      const img = new Image();
      view.objectURL = URL.createObjectURL(blob);
      img.alt = view.name;
      img.src = view.objectURL;
      await img.decode();
      if (signal.aborted) return;
      view.content.replaceChildren(img);
      view.status.textContent = '';
      return;
    }
    if (blob.type !== 'application/pdf') throw Error();
    const [pdfjs, data] = await Promise.all([import('./pdfjs-5.4.624/pdf.min.mjs'),blob.arrayBuffer()]);
    if (signal.aborted) return;
    const base = new URL('./pdfjs-5.4.624/',import.meta.url).href;
    pdfjs.GlobalWorkerOptions.workerSrc = base+'pdf.worker.min.mjs';
    view.loading = pdfjs.getDocument({data,cMapUrl:base+'cmaps/',cMapPacked:true,standardFontDataUrl:base+'standard_fonts/',wasmUrl:base+'wasm/',iccUrl:base+'iccs/',isEvalSupported:false});
    view.pdf = await view.loading.promise;
    if (!signal.aborted) await drawPage(view,1);
  } catch { fail(view); }
}

function showMenus() {
  views = names.map((name,index)=>{
    const figure = template.content.firstElementChild.cloneNode(true);
    const view = {
      name, url:groupURL+'&menu='+(index+1), controller:new AbortController(), sequence:0, page:1,
      content:figure.querySelector('.menu-content'), status:figure.querySelector('.menu-status'),
      pages:figure.querySelector('.menu-pages'), pageLabel:figure.querySelector('.menu-page'),
      prev:figure.querySelector('.menu-prev'), next:figure.querySelector('.menu-next')
    };
    view.prev.onclick = () => void drawPage(view,view.page-1);
    view.next.onclick = () => void drawPage(view,view.page+1);
    panel.append(figure);
    return view;
  });
  views.forEach(view=>void load(view));
}

function sync() {
  const open = names.length>0 && ownerHash === location.hash && history.state?.menuFor === ownerHash;
  toggle.setAttribute('aria-expanded',String(open));
  toggle.textContent = open ? '收合菜單' : '展開菜單';
  panel.hidden = !open;
  if (!open && views.length) release();
  else if (open && !views.length) showMenus();
}

export function setMenu(url, fileNames=[]) {
  if (groupURL !== url || ownerHash !== location.hash || fileNames.length !== names.length || fileNames.some((name,i)=>name!==names[i])) release();
  groupURL = url;
  names = fileNames;
  ownerHash = location.hash;
  byId('menu').hidden = !names.length;
  sync();
}

toggle.onclick = () => {
  if (!panel.hidden) { history.back(); return; }
  history.pushState({...history.state,menuFor:location.hash},'',location.href);
  sync();
};
window.addEventListener('popstate',sync);
