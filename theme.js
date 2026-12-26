(() => {
  const storageKey='ujire:color-theme';
  const scheme=matchMedia('(prefers-color-scheme: dark)');
  const root=document.documentElement;
  const color=document.querySelector('meta[name="theme-color"]');
  let choice;
  let toggle;

  function readChoice() {
    try {
      const saved=localStorage.getItem(storageKey);
      return saved==='dark' || saved==='light'?saved:null;
    } catch {
      return null;
    }
  }

  function apply() {
    const dark=choice?choice==='dark':scheme.matches;
    root.dataset.theme=dark?'dark':'light';
    if (color) color.content=dark?'#111c2c':'#16294b';
    if (toggle) {
      toggle.setAttribute('aria-pressed',String(dark));
      toggle.title=dark?'Switch to light mode':'Switch to dark mode';
    }
  }

  choice=readChoice();
  apply();
  scheme.addEventListener?.('change',apply);
  addEventListener('storage',event=>{
    if (event.key===storageKey || event.key===null) {
      choice=readChoice();
      apply();
    }
  });
  document.addEventListener('DOMContentLoaded',()=>{
    toggle=document.querySelector('[data-theme-toggle]');
    if (!toggle) return;
    toggle.addEventListener('click',()=>{
      choice=root.dataset.theme==='dark'?'light':'dark';
      try {localStorage.setItem(storageKey,choice);} catch {}
      apply();
    });
    apply();
    toggle.hidden=false;
  },{once:true});
})();
