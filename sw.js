/* Мои слова — офлайн-кэш */
const VERSION = 'v19';
const SHELL = ["./", "./index.html", "./app.js?v=19", "./store.js?v=19", "./style.css?v=19", "./starter.json", "./icon.svg", "./icon-180.png", "./icon-192.png", "./icon-512.png", "./manifest.webmanifest"];
const AUDIO = ["./audio/adjustable-wrench.mp3", "./audio/angle-grinder.mp3", "./audio/angry.mp3", "./audio/ankle.mp3", "./audio/annoyed.mp3", "./audio/ashamed.mp3", "./audio/axle.mp3", "./audio/back-up.mp3", "./audio/back.mp3", "./audio/band-aid.mp3", "./audio/bandage.mp3", "./audio/bleeding.mp3", "./audio/blister.mp3", "./audio/bone.mp3", "./audio/bored.mp3", "./audio/brake-pedal.mp3", "./audio/brazing.mp3", "./audio/break-down.mp3", "./audio/bruise.mp3", "./audio/burn.mp3", "./audio/calm.mp3", "./audio/careless.mp3", "./audio/carry-on.mp3", "./audio/cheek.mp3", "./audio/chest.mp3", "./audio/chin.mp3", "./audio/chisel.mp3", "./audio/clutch.mp3", "./audio/condenser.mp3", "./audio/confused.mp3", "./audio/crowbar.mp3", "./audio/cut.mp3", "./audio/dashboard.mp3", "./audio/defrost.mp3", "./audio/discharge-line.mp3", "./audio/dizzy.mp3", "./audio/drill-bit.mp3", "./audio/driver-s-license.mp3", "./audio/elbow.mp3", "./audio/evaporator.mp3", "./audio/expansion-valve.mp3", "./audio/eyebrow.mp3", "./audio/eyelid.mp3", "./audio/fan-motor.mp3", "./audio/feeler-gauge.mp3", "./audio/fever.mp3", "./audio/figure-out.mp3", "./audio/file.mp3", "./audio/fill-in.mp3", "./audio/filter-drier.mp3", "./audio/find-out.mp3", "./audio/fingernail.mp3", "./audio/flare.mp3", "./audio/flat-tire.mp3", "./audio/forehead.mp3", "./audio/fracture.mp3", "./audio/frost.mp3", "./audio/gearbox.mp3", "./audio/get-along.mp3", "./audio/give-up.mp3", "./audio/grateful.mp3", "./audio/hacksaw.mp3", "./audio/hang-up.mp3", "./audio/head.mp3", "./audio/headache.mp3", "./audio/headlight.mp3", "./audio/heel.mp3", "./audio/hip.mp3", "./audio/honest.mp3", "./audio/intersection.mp3", "./audio/invoice.mp3", "./audio/itch.mp3", "./audio/jack.mp3", "./audio/jaw.mp3", "./audio/jealous.mp3", "./audio/kidney.mp3", "./audio/knee.mp3", "./audio/lazy.mp3", "./audio/leak.mp3", "./audio/liver.mp3", "./audio/lonely.mp3", "./audio/look-after.mp3", "./audio/look-for.mp3", "./audio/loose.mp3", "./audio/lose.mp3", "./audio/loudly.mp3", "./audio/lower-back.mp3", "./audio/lungs.mp3", "./audio/manifold-gauge.mp3", "./audio/manufacturer.mp3", "./audio/muscle.mp3", "./audio/neck.mp3", "./audio/numb.mp3", "./audio/oatmeal.mp3", "./audio/ointment.mp3", "./audio/painkiller.mp3", "./audio/palm.mp3", "./audio/patient.mp3", "./audio/pick-up.mp3", "./audio/pliers.mp3", "./audio/polite.mp3", "./audio/porridge.mp3", "./audio/pressure-switch.mp3", "./audio/produce.mp3", "./audio/proud.mp3", "./audio/pull-a-muscle.mp3", "./audio/put-off.mp3", "./audio/put-on.mp3", "./audio/rash.mp3", "./audio/receiver.mp3", "./audio/recovery-machine.mp3", "./audio/reliable.mp3", "./audio/relieved.mp3", "./audio/rib.mp3", "./audio/rude.mp3", "./audio/run-out-of.mp3", "./audio/scared.mp3", "./audio/screwdriver.mp3", "./audio/set-up.mp3", "./audio/shin.mp3", "./audio/shoulder.mp3", "./audio/show-up.mp3", "./audio/shut-down.mp3", "./audio/side-cutters.mp3", "./audio/sight-glass.mp3", "./audio/skin.mp3", "./audio/slowly.mp3", "./audio/socket-wrench.mp3", "./audio/solenoid-valve.mp3", "./audio/sore-throat.mp3", "./audio/spare-parts.mp3", "./audio/spare-tire.mp3", "./audio/speed-limit.mp3", "./audio/spine.mp3", "./audio/splinter.mp3", "./audio/sprain.mp3", "./audio/steering-wheel.mp3", "./audio/stitches.mp3", "./audio/stomach.mp3", "./audio/stubborn.mp3", "./audio/subcooling.mp3", "./audio/suction-line.mp3", "./audio/superheat.mp3", "./audio/swelling.mp3", "./audio/take-off.mp3", "./audio/talkative.mp3", "./audio/tape-measure.mp3", "./audio/thigh.mp3", "./audio/throat.mp3", "./audio/thumb.mp3", "./audio/tire.mp3", "./audio/tired.mp3", "./audio/toe.mp3", "./audio/tongue.mp3", "./audio/toothache.mp3", "./audio/top-up.mp3", "./audio/torque-wrench.mp3", "./audio/tow-truck.mp3", "./audio/trailer.mp3", "./audio/truck-mounted-crane.mp3", "./audio/turn-off.mp3", "./audio/turn-on.mp3", "./audio/upset.mp3", "./audio/vacuum-pump.mp3", "./audio/vise.mp3", "./audio/waist.mp3", "./audio/windshield.mp3", "./audio/wipers.mp3", "./audio/worried.mp3", "./audio/wrench.mp3", "./audio/wrist.mp3"];
let warming = null;
function warm() {
  if (warming) return warming;
  warming = (async () => {
    try { const dc = await caches.open('dict-v1'); if (!(await dc.match('./mueller.json'))) await dc.add('./mueller.json'); } catch (err) { /* later */ }
    const a = await caches.open('audio-v1');
    for (const u of AUDIO) { try { if (!(await a.match(u))) await a.add(u); } catch (err) { /* skip */ } }
  })().finally(() => { warming = null; });
  return warming;
}
self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open('shell-' + VERSION); await c.addAll(SHELL);
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('shell-') && k !== 'shell-' + VERSION) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener('message', (e) => { if (e.data === 'warm') e.waitUntil(warm()); });
self.addEventListener('fetch', (e) => {
  const req = e.request; if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === location.origin) {
    if (req.mode === 'navigate') {
      e.respondWith((async () => {
        const c = await caches.open('shell-' + VERSION);
        const hit = await c.match('./index.html') || await caches.match('./index.html');
        const net = fetch(req).then((r) => { if (r.ok) c.put('./index.html', r.clone()); return r; });
        if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
        return net;
      })());
      return;
    }
    if (req.headers.get('range')) {
      e.respondWith((async () => {
        const hit = await caches.match(url.pathname.replace(/^.*\/audio\//, './audio/')) || await caches.match(req.url);
        if (!hit) return fetch(req);
        const buf = await hit.arrayBuffer(); const m = /bytes=(\d+)-(\d*)/.exec(req.headers.get('range')) || [];
        const start = Number(m[1] || 0), end = m[2] ? Number(m[2]) : buf.byteLength - 1;
        return new Response(buf.slice(start, end + 1), { status: 206, headers: { 'Content-Type': 'audio/mpeg', 'Content-Range': `bytes ${start}-${end}/${buf.byteLength}`, 'Content-Length': String(end - start + 1), 'Accept-Ranges': 'bytes' } });
      })());
      return;
    }
    e.respondWith(caches.match(req, { ignoreSearch: false }).then((hit) => hit || fetch(req).then((r) => {
      if (r.ok && url.pathname.includes('/audio/')) { const cp = r.clone(); caches.open('audio-v1').then((c) => c.put(req, cp)); }
      if (r.ok && url.pathname.endsWith('/mueller.json')) { const cp = r.clone(); caches.open('dict-v1').then((c) => c.put('./mueller.json', cp)); }
      return r;
    })));
    return;
  }
  if (/fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {
    e.respondWith(caches.open('fonts').then(async (c) => {
      const hit = await c.match(req);
      const net = fetch(req).then((r) => { c.put(req, r.clone()); return r; }).catch(() => hit);
      return hit || net;
    }));
  }
});
