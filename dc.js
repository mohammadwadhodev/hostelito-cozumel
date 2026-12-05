/* Tiny runtime for exported Design Components: {{holes}}, sc-for, sc-if, events, DOM morphing. */
(function () {
  var HOLE = /\{\{\s*([^}]+?)\s*\}\}/g, WHOLE = /^\{\{\s*([^}]+?)\s*\}\}$/;
  function resolve(path, scope) {
    path = path.trim();
    if (path === 'true') return true; if (path === 'false') return false;
    if (/^-?\d+(\.\d+)?$/.test(path)) return parseFloat(path);
    var parts = path.split('.'), v = scope;
    for (var i = 0; i < parts.length; i++) { if (v == null) return undefined; v = v[parts[i]]; }
    return v;
  }
  function interp(str, scope) { return str.replace(HOLE, function (_, p) { var v = resolve(p, scope); return v == null ? '' : String(v); }); }

  function proc(node, scope) {
    if (node.nodeType === 3) return [document.createTextNode(interp(node.nodeValue, scope))];
    if (node.nodeType !== 1) return [];
    var tag = node.tagName.toLowerCase(), out = [], i, j;
    if (tag === 'template' && node.hasAttribute('data-scfor')) {
      var list = resolve((node.getAttribute('list') || '').replace(/[{}]/g, ''), scope) || [];
      var as = node.getAttribute('as') || 'item';
      for (i = 0; i < list.length; i++) {
        var sc = Object.create(scope); sc[as] = list[i]; sc.$index = i;
        var kids = node.content.childNodes;
        for (j = 0; j < kids.length; j++) out.push.apply(out, proc(kids[j], sc));
      }
      return out;
    }
    if (tag === 'template' && node.hasAttribute('data-scif')) {
      if (resolve((node.getAttribute('value') || '').replace(/[{}]/g, ''), scope)) {
        var k2 = node.content.childNodes;
        for (j = 0; j < k2.length; j++) out.push.apply(out, proc(k2[j], scope));
      }
      return out;
    }
    var el = node.namespaceURI && node.namespaceURI !== 'http://www.w3.org/1999/xhtml'
      ? document.createElementNS(node.namespaceURI, node.tagName) : document.createElement(tag);
    el._h = {};
    for (i = 0; i < node.attributes.length; i++) {
      var a = node.attributes[i], name = a.name, val = a.value, m = val.match(WHOLE);
      if (name.indexOf('hint-') === 0) continue;
      if (name.slice(0, 2) === 'on') { if (m) { var fn = resolve(m[1], scope); if (typeof fn === 'function') el._h[name.slice(2)] = fn; } continue; }
      if (m) {
        var v = resolve(m[1], scope);
        if (v === false || v == null) continue;
        el.setAttribute(name, v === true ? '' : String(v));
      } else el.setAttribute(name, interp(val, scope));
    }
    var ch = node.tagName.toLowerCase() === 'template' ? node.content.childNodes : node.childNodes;
    for (i = 0; i < ch.length; i++) { var r = proc(ch[i], scope); for (j = 0; j < r.length; j++) el.appendChild(r[j]); }
    if ((tag === 'select' || tag === 'input' || tag === 'textarea') && el.hasAttribute('value')) el.value = el.getAttribute('value');
    return [el];
  }

  function syncProps(live, src) {
    var t = live.tagName;
    if (t === 'INPUT' || t === 'SELECT' || t === 'TEXTAREA') {
      if (src.hasAttribute('value') && document.activeElement !== live) live.value = src.getAttribute('value');
    }
  }
  function morph(live, src) {
    if (live.nodeType !== src.nodeType || live.nodeName !== src.nodeName) { live.parentNode.replaceChild(src, live); return; }
    if (live.nodeType === 3) { if (live.nodeValue !== src.nodeValue) live.nodeValue = src.nodeValue; return; }
    var i, a;
    for (i = live.attributes.length - 1; i >= 0; i--) { a = live.attributes[i].name; if (!src.hasAttribute(a)) live.removeAttribute(a); }
    for (i = 0; i < src.attributes.length; i++) { a = src.attributes[i]; if (live.getAttribute(a.name) !== a.value) live.setAttribute(a.name, a.value); }
    live._h = src._h;
    morphChildren(live, src);
    syncProps(live, src);
  }
  function morphChildren(live, src) {
    var ln = Array.prototype.slice.call(live.childNodes), sn = Array.prototype.slice.call(src.childNodes), i;
    for (i = 0; i < sn.length; i++) { if (i < ln.length) morph(ln[i], sn[i]); else live.appendChild(sn[i]); }
    for (i = sn.length; i < ln.length; i++) live.removeChild(ln[i]);
  }

  function DCLogic(props) { this.props = props || {}; this.state = {}; }
  DCLogic.prototype.setState = function (p) {
    var s = typeof p === 'function' ? p(this.state) : p, k;
    var n = {}; for (k in this.state) n[k] = this.state[k]; for (k in s) n[k] = s[k];
    this.state = n; this._schedule();
  };
  DCLogic.prototype.forceUpdate = function () { this._schedule(); };
  DCLogic.prototype._schedule = function () { var me = this; if (me._q) return; me._q = true; Promise.resolve().then(function () { me._q = false; me._render(); }); };
  window.DCLogic = DCLogic;

  window.mountDC = function (tplId, scriptId, rootId) {
    var tpl = document.getElementById(tplId), root = document.getElementById(rootId);
    var Comp = new Function('DCLogic', document.getElementById(scriptId).textContent + '\n;return Component;')(DCLogic);
    var inst = new Comp({});
    inst._render = function () {
      var holder = document.createElement('div'), nodes = [], kids = tpl.content.childNodes, i, j;
      var vals = inst.renderVals ? inst.renderVals() : {};
      for (i = 0; i < kids.length; i++) { var r = proc(kids[i], vals); for (j = 0; j < r.length; j++) holder.appendChild(r[j]); }
      morphChildren(root, holder);
    };
    function dispatch(type) {
      return function (e) {
        var n = e.target;
        while (n && n !== root.parentNode) {
          if (n._h) {
            var f = n._h[type === 'input' ? 'change' : type];
            if (f && (type !== 'input' || (n.tagName === 'INPUT' && /text|search|email|tel|number/.test(n.type)) || n.tagName === 'TEXTAREA')) { f(e); return; }
            if (f && type === 'change' && !(n.tagName === 'INPUT' && /text|search|email|tel/.test(n.type))) { f(e); return; }
          }
          n = n.parentNode;
        }
      };
    }
    root.addEventListener('click', dispatch('click'));
    root.addEventListener('change', dispatch('change'));
    root.addEventListener('input', dispatch('input'));
    inst._render();
    if (inst.componentDidMount) inst.componentDidMount();
  };
})();
