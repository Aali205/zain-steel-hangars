(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  var db = null;
  var projectFilter = 'all';

  var ICONS = [
    ['gate', 'Gates'], ['roof', 'Tile roof'], ['retractable', 'Moving roof'], ['door', 'Doors'], ['hangar', 'Hangar'],
    ['cold', 'Cold room'], ['elevator', 'Elevator'], ['stairs', 'Stairs'], ['garden', 'Garden'], ['steel', 'Steel']
  ];

  /* ---------------- helpers ---------------- */
  function api(url, opts) {
    return fetch(url, Object.assign({ credentials: 'same-origin' }, opts || {})).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (body) {
        if (r.status === 401 && url !== '/api/admin/login') { show('login'); }
        if (!r.ok) throw new Error(body.error || 'Something went wrong.');
        return body;
      });
    });
  }
  function jsonOpts(method, data) {
    return { method: method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) };
  }
  var toastTimer;
  function toast(text) {
    var t = $('[data-toast]');
    t.textContent = text;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2600);
  }
  function show(view) {
    $$('[data-view]').forEach(function (el) { el.hidden = el.dataset.view !== view; });
  }
  function catById(id) { return db.galleryCategories.find(function (c) { return c.id === id; }); }
  function fmtDate(iso) {
    try { return new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }); } catch (e) { return iso; }
  }

  /* ---------------- auth ---------------- */
  $('[data-login]').addEventListener('submit', function (e) {
    e.preventDefault();
    var msg = $('[data-login-msg]');
    msg.textContent = '';
    api('/api/admin/login', jsonOpts('POST', { password: $('#pw').value }))
      .then(function () { $('#pw').value = ''; boot(); })
      .catch(function (err) { msg.textContent = err.message; });
  });

  $('[data-logout]').addEventListener('click', function () {
    api('/api/admin/logout', { method: 'POST' }).finally(function () { show('login'); });
  });

  function boot() {
    return api('/api/admin/data').then(function (data) {
      db = data;
      show('app');
      renderAll();
    });
  }

  /* ---------------- tabs ---------------- */
  function openTab(name) {
    $$('.side-nav button').forEach(function (b) { b.classList.toggle('active', b.dataset.tab === name); });
    $$('[data-panel]').forEach(function (p) { p.hidden = p.dataset.panel !== name; });
    window.scrollTo(0, 0);
  }
  $$('.side-nav button').forEach(function (b) { b.addEventListener('click', function () { openTab(b.dataset.tab); }); });
  $$('[data-quick]').forEach(function (b) {
    b.addEventListener('click', function () { openTab(b.dataset.quick); openEditor(b.dataset.quick); });
  });
  $$('[data-new]').forEach(function (b) { b.addEventListener('click', function () { openEditor(b.dataset.new); }); });

  /* ---------------- rendering ---------------- */
  function renderAll() {
    renderDashboard();
    renderProducts();
    renderProjects();
    renderCategories();
    renderMessages();
    renderSettings();
  }

  function renderDashboard() {
    var unread = db.messages.filter(function (m) { return !m.read; }).length;
    var badge = $('[data-unread]');
    badge.hidden = !unread;
    badge.textContent = unread;
    $('[data-kpis]').innerHTML = [
      [db.products.length, 'Products · المنتجات'],
      [db.projects.length, 'Projects · المشاريع'],
      [db.galleryCategories.length, 'Gallery sections · الأقسام'],
      [unread, 'New requests · طلبات جديدة']
    ].map(function (k) { return '<div class="kpi"><b>' + k[0] + '</b><span>' + esc(k[1]) + '</span></div>'; }).join('');
    var recent = db.messages.slice(0, 3);
    $('[data-recent]').innerHTML = recent.length ? recent.map(messageCard).join('') : '<div class="empty">No requests yet. <span class="ar">لا توجد طلبات بعد</span></div>';
  }

  function renderProducts() {
    var list = $('[data-list="products"]');
    list.innerHTML = db.products.length ? db.products.map(function (p) {
      return '<div class="item"><img src="' + esc(p.image) + '" alt="">' +
        '<div class="body"><h3>' + esc(p.name_en) + '</h3><div class="ar-t" dir="rtl">' + esc(p.name_ar) + '</div></div>' +
        '<div class="actions"><button class="abtn ghost sm" data-edit="products" data-id="' + esc(p.id) + '">Edit · تعديل</button>' +
        '<button class="abtn danger sm" data-del="products" data-id="' + esc(p.id) + '">Delete · حذف</button></div></div>';
    }).join('') : '<div class="empty">No products yet. <span class="ar">لا توجد منتجات</span></div>';
  }

  function renderProjects() {
    $('[data-project-filter]').innerHTML = [['all', 'All · الكل']].concat(db.galleryCategories.map(function (c) { return [c.id, c.name_en + ' · ' + c.name_ar]; }))
      .map(function (c) { return '<button class="chip' + (projectFilter === c[0] ? ' active' : '') + '" data-pf="' + esc(c[0]) + '">' + esc(c[1]) + '</button>'; }).join('');
    var items = db.projects.filter(function (p) { return projectFilter === 'all' || p.categoryId === projectFilter; });
    $('[data-list="projects"]').innerHTML = items.length ? items.map(function (p) {
      var c = catById(p.categoryId);
      return '<div class="item"><img src="' + esc(p.image) + '" alt="">' +
        '<div class="body"><h3>' + esc(p.title_en) + '</h3><div class="ar-t" dir="rtl">' + esc(p.title_ar) + '</div>' +
        (c ? '<span class="tag">' + esc(c.name_en + ' · ' + c.name_ar) + '</span>' : '') + '</div>' +
        '<div class="actions"><button class="abtn ghost sm" data-edit="projects" data-id="' + esc(p.id) + '">Edit · تعديل</button>' +
        '<button class="abtn danger sm" data-del="projects" data-id="' + esc(p.id) + '">Delete · حذف</button></div></div>';
    }).join('') : '<div class="empty">No projects in this section yet. <span class="ar">لا توجد مشاريع في هذا القسم</span></div>';
  }

  function renderCategories() {
    $('[data-list="categories"]').innerHTML = db.galleryCategories.length ? db.galleryCategories.map(function (c) {
      var n = db.projects.filter(function (p) { return p.categoryId === c.id; }).length;
      return '<div class="row"><svg class="ic"><use href="/img/icons.svg#' + esc(c.icon) + '"/></svg>' +
        '<div class="grow"><h3>' + esc(c.name_en) + ' <span class="ar">' + esc(c.name_ar) + '</span></h3><div class="count">' + n + ' project(s) · مشروع</div></div>' +
        '<button class="abtn ghost sm" data-edit="categories" data-id="' + esc(c.id) + '">Edit · تعديل</button>' +
        '<button class="abtn danger sm" data-del="categories" data-id="' + esc(c.id) + '">Delete · حذف</button></div>';
    }).join('') : '<div class="empty">No sections yet.</div>';
  }

  function messageCard(m) {
    var digits = String(m.phone || '').replace(/\D/g, '');
    var meta = [];
    if (m.company) meta.push('🏢 ' + esc(m.company));
    if (m.email) meta.push('<a href="mailto:' + esc(m.email) + '">' + esc(m.email) + '</a>');
    if (m.phone) meta.push('<a href="tel:' + esc(m.phone.replace(/\s/g, '')) + '" dir="ltr">' + esc(m.phone) + '</a>');
    if (m.product) meta.push('Product: <b>' + esc(m.product) + '</b>');
    if (m.grade) meta.push('Grade: ' + esc(m.grade));
    if (m.subject) meta.push('Subject: ' + esc(m.subject));
    meta.push(esc(fmtDate(m.createdAt)));
    return '<div class="msg-card' + (m.read ? '' : ' unread') + '">' +
      '<div class="msg-top"><h3><span class="type ' + esc(m.type) + '">' + (m.type === 'quote' ? 'Quote · عرض سعر' : 'Inquiry · استفسار') + '</span>' + esc(m.name) + '</h3></div>' +
      '<div class="msg-meta">' + meta.join('<span>·</span>') + '</div>' +
      '<div class="msg-text">' + esc(m.message) + '</div>' +
      '<div class="msg-actions">' +
        (m.attachment ? '<a class="abtn ghost sm" href="/api/admin/attachments/' + encodeURIComponent(m.attachment) + '">📎 ' + esc(m.attachmentName || 'Attachment') + '</a>' : '') +
        (digits ? '<a class="abtn sm" style="background:#e7f6ed;color:#128a3f" target="_blank" rel="noopener" href="https://wa.me/' + digits + '">WhatsApp</a>' : '') +
        (m.email ? '<a class="abtn ghost sm" href="mailto:' + esc(m.email) + '?subject=' + encodeURIComponent('Zain Steel — ' + (m.type === 'quote' ? 'Your quote request' : 'Your inquiry')) + '">Reply by email</a>' : '') +
        '<button class="abtn ghost sm" data-read="' + esc(m.id) + '" data-val="' + (m.read ? '0' : '1') + '">' + (m.read ? 'Mark unread' : 'Mark as read · تمت القراءة') + '</button>' +
        '<button class="abtn danger sm" data-del="messages" data-id="' + esc(m.id) + '">Delete · حذف</button>' +
      '</div></div>';
  }

  function renderMessages() {
    $('[data-list="messages"]').innerHTML = db.messages.length ? db.messages.map(messageCard).join('') : '<div class="empty">No requests yet. When customers send a quote request or inquiry from the website, it appears here.<br><span class="ar">عندما يرسل العملاء طلباً من الموقع سيظهر هنا</span></div>';
  }

  function renderSettings() {
    var form = $('[data-settings]');
    Object.keys(db.settings).forEach(function (k) { if (form.elements[k]) form.elements[k].value = db.settings[k] || ''; });
  }

  /* ---------------- actions ---------------- */
  document.addEventListener('click', function (e) {
    var pf = e.target.closest('[data-pf]');
    if (pf) { projectFilter = pf.dataset.pf; renderProjects(); return; }

    var ed = e.target.closest('[data-edit]');
    if (ed) { openEditor(ed.dataset.edit, ed.dataset.id); return; }

    var del = e.target.closest('[data-del]');
    if (del) {
      if (!confirm('Delete this item? This cannot be undone.\nهل تريد الحذف؟ لا يمكن التراجع.')) return;
      var key = del.dataset.del;
      api('/api/admin/' + key + '/' + encodeURIComponent(del.dataset.id), { method: 'DELETE' })
        .then(function () {
          var coll = key === 'categories' ? 'galleryCategories' : key;
          db[coll] = db[coll].filter(function (x) { return x.id !== del.dataset.id; });
          renderAll();
          toast('Deleted · تم الحذف');
        })
        .catch(function (err) { alert(err.message); });
      return;
    }

    var rd = e.target.closest('[data-read]');
    if (rd) {
      api('/api/admin/messages/' + encodeURIComponent(rd.dataset.read), jsonOpts('PATCH', { read: rd.dataset.val === '1' }))
        .then(function (m) {
          var i = db.messages.findIndex(function (x) { return x.id === m.id; });
          db.messages[i] = m;
          renderMessages();
          renderDashboard();
        });
    }
  });

  $('[data-settings]').addEventListener('submit', function (e) {
    e.preventDefault();
    var data = Object.fromEntries(new FormData(e.target));
    api('/api/admin/settings', jsonOpts('PUT', data))
      .then(function (s) { db.settings = s; toast('Saved · تم الحفظ'); })
      .catch(function (err) { alert(err.message); });
  });

  /* ---------------- editor ---------------- */
  var modal = $('[data-modal]');
  var editor = $('[data-editor]');
  var editing = null;

  var CONFIG = {
    products: {
      title: ['Product', 'منتج'],
      coll: 'products',
      multipart: true,
      fields: function (x) {
        return field('name_en', 'Name (English)', x.name_en, 'input', true) +
          field('name_ar', 'الاسم (عربي)', x.name_ar, 'input', true, 'rtl') +
          field('desc_en', 'Short description (English)', x.desc_en, 'textarea') +
          field('desc_ar', 'وصف قصير (عربي)', x.desc_ar, 'textarea', false, 'rtl') +
          photo(x.image);
      }
    },
    projects: {
      title: ['Project', 'مشروع'],
      coll: 'projects',
      multipart: true,
      fields: function (x) {
        var opts = db.galleryCategories.map(function (c) {
          return '<option value="' + esc(c.id) + '"' + (c.id === (x.categoryId || (projectFilter !== 'all' ? projectFilter : '')) ? ' selected' : '') + '>' + esc(c.name_en + ' · ' + c.name_ar) + '</option>';
        }).join('');
        return '<div class="grid2" style="margin:0">' +
          '<label>Gallery section <span class="ar">القسم</span><select name="categoryId" required><option value="">Choose… · اختر</option>' + opts + '</select></label><span></span>' +
          field('title_en', 'Title (English)', x.title_en, 'input', true) +
          field('title_ar', 'العنوان (عربي)', x.title_ar, 'input', true, 'rtl') +
          field('location_en', 'Location (English)', x.location_en || (x.id ? '' : 'Syria'), 'input') +
          field('location_ar', 'الموقع (عربي)', x.location_ar || (x.id ? '' : 'سوريا'), 'input', false, 'rtl') +
          '</div>' + photo(x.image);
      }
    },
    categories: {
      title: ['Gallery section', 'قسم'],
      coll: 'galleryCategories',
      multipart: false,
      fields: function (x) {
        var current = x.icon || 'gate';
        return '<div class="grid2" style="margin:0">' +
          field('name_en', 'Name (English)', x.name_en, 'input', true) +
          field('name_ar', 'الاسم (عربي)', x.name_ar, 'input', true, 'rtl') + '</div>' +
          '<div><div style="font-weight:600;font-size:13px;margin-bottom:8px">Icon <span class="ar">الأيقونة</span></div><div class="icon-pick">' +
          ICONS.map(function (ic) {
            return '<label><input type="radio" name="icon" value="' + ic[0] + '"' + (ic[0] === current ? ' checked' : '') + '><svg><use href="/img/icons.svg#' + ic[0] + '"/></svg>' + ic[1] + '</label>';
          }).join('') + '</div></div>';
      }
    }
  };

  function field(name, label, value, type, required, dir) {
    var attrs = ' name="' + name + '"' + (required ? ' required' : '') + (dir ? ' dir="' + dir + '"' : '');
    var control = type === 'textarea'
      ? '<textarea' + attrs + '>' + esc(value || '') + '</textarea>'
      : '<input' + attrs + ' value="' + esc(value || '') + '">';
    return '<label>' + esc(label) + (required ? ' *' : '') + control + '</label>';
  }

  function photo(src) {
    return '<div class="photo-pick"><img src="' + esc(src || '') + '" alt="" data-preview' + (src ? '' : ' style="visibility:hidden"') + '>' +
      '<label>Photo <span class="ar">الصورة</span><input type="file" name="image" accept="image/jpeg,image/png,image/webp" data-photo>' +
      '<span class="hint">JPG, PNG or WEBP, up to 8 MB. A wide photo (landscape) looks best.</span></label></div>';
  }

  function openEditor(type, id) {
    var cfg = CONFIG[type];
    var item = id ? db[cfg.coll].find(function (x) { return x.id === id; }) : {};
    editing = { type: type, id: id || null };
    $('[data-editor-title]').innerHTML = (id ? 'Edit ' : 'Add ') + esc(cfg.title[0]) + ' <span class="ar">' + (id ? 'تعديل ' : 'إضافة ') + esc(cfg.title[1]) + '</span>';
    $('[data-editor-body]').innerHTML = cfg.fields(item);
    $('[data-editor-msg]').textContent = '';
    modal.hidden = false;
    var first = $('input:not([type=file]):not([type=radio]), select', editor);
    if (first) first.focus();
  }

  function closeEditor() { modal.hidden = true; editing = null; }
  $$('[data-close]').forEach(function (b) { b.addEventListener('click', closeEditor); });
  modal.addEventListener('click', function (e) { if (e.target === modal) closeEditor(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !modal.hidden) closeEditor(); });

  editor.addEventListener('change', function (e) {
    if (!e.target.matches('[data-photo]')) return;
    var file = e.target.files[0], img = $('[data-preview]', editor);
    if (file) { img.src = URL.createObjectURL(file); img.style.visibility = 'visible'; }
  });

  editor.addEventListener('submit', function (e) {
    e.preventDefault();
    var cfg = CONFIG[editing.type];
    var msg = $('[data-editor-msg]');
    if (!editor.checkValidity()) { msg.textContent = 'Please fill in the required fields (*). · يرجى تعبئة الحقول المطلوبة'; return; }
    var fd = new FormData(editor);
    if (cfg.multipart && !editing.id && !(fd.get('image') && fd.get('image').size)) { msg.textContent = 'Please choose a photo. · يرجى اختيار صورة'; return; }
    var url = '/api/admin/' + editing.type + (editing.id ? '/' + encodeURIComponent(editing.id) : '');
    var method = editing.id ? 'PUT' : 'POST';
    var opts;
    if (cfg.multipart) {
      if (fd.get('image') && !fd.get('image').size) fd.delete('image');
      opts = { method: method, body: fd };
    } else {
      opts = jsonOpts(method, Object.fromEntries(fd));
    }
    var submit = $('button[type=submit]', editor);
    submit.disabled = true;
    msg.textContent = '';
    api(url, opts)
      .then(function (saved) {
        var list = db[cfg.coll];
        var i = list.findIndex(function (x) { return x.id === saved.id; });
        if (i >= 0) list[i] = saved; else list.push(saved);
        closeEditor();
        renderAll();
        toast('Saved — it is live on the website · تم الحفظ');
      })
      .catch(function (err) { msg.textContent = err.message; })
      .finally(function () { submit.disabled = false; });
  });

  /* ---------------- start ---------------- */
  api('/api/admin/me').then(function (r) { if (r.loggedIn) boot(); else show('login'); }).catch(function () { show('login'); });
})();
