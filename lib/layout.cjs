const pixelTolerance = 1;

async function measureLayout(page) {
  return page.evaluate(tolerance => {
    const root = document.documentElement;
    const width = root.clientWidth;
    const scrollWidth = (document.scrollingElement ?? root).scrollWidth;
    if (scrollWidth <= width + tolerance) return { width, scrollWidth, suspects: [] };

    const suspects = [];
    const clips = new WeakMap();
    for (const element of document.body?.querySelectorAll('*') ?? []) {
      const rect = element.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;

      let { left, right } = rect;
      for (let parent = element.parentElement; parent && parent !== root; parent = parent.parentElement) {
        if (!clips.has(parent)) {
          clips.set(parent, getComputedStyle(parent).overflowX === 'visible'
            ? null : parent.getBoundingClientRect());
        }
        const clip = clips.get(parent);
        if (clip) {
          left = Math.max(left, clip.left);
          right = Math.min(right, clip.right);
        }
      }
      const outside = Math.max(right - width, -left);
      if (left >= right || outside <= tolerance) continue;

      const selector = element.id
        ? '#' + CSS.escape(element.id)
        : element.localName + [...element.classList].slice(0, 2)
            .map(name => '.' + CSS.escape(name)).join('');
      suspects.push({ selector, outside: Math.round(outside) });
    }
    suspects.sort((a, b) => b.outside - a.outside);
    return { width, scrollWidth, suspects: [...new Set(suspects.map(item => item.selector))].slice(0, 3) };
  }, pixelTolerance);
}

module.exports = { measureLayout, pixelTolerance };
