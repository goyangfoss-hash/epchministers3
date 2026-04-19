const CACHE='workschedule-v2';
const ASSETS=['/','/index.html','/app.js','/manifest.json','/icon-192.png'];
self.addEventListener('install',e=>{ e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting())); });
self.addEventListener('activate',e=>{ e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())); });
self.addEventListener('fetch',e=>{ if(e.request.method!=='GET')return; e.respondWith(caches.match(e.request).then(c=>c||fetch(e.request))); });
self.addEventListener('push',e=>{ const d=e.data?.json()||{}; e.waitUntil(self.registration.showNotification(d.title||'근무표 알림',{body:d.body||'새 알림',icon:'/icon-192.png',vibrate:[200,100,200]})); });
self.addEventListener('notificationclick',e=>{ e.notification.close(); e.waitUntil(clients.matchAll({type:'window'}).then(cs=>cs.length?cs[0].focus():clients.openWindow('/'))); });
