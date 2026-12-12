// Prediction spike entry (spike.html, SPEC §12.11; BUILD_PLAN CTM2, checkpoint C1). Without `?code=`
// it is the TV/laptop side (host.ts); with `?code=ABCD` it is the monkey's phone (phone.ts). A
// checkpoint page: CTM10 deletes it once the real round flow streams to the monkey.
import '../styles/brand.css';
import './spike.css';

const code = new URLSearchParams(location.search).get('code')?.trim().toUpperCase();
if (code) void import('./phone').then((m) => m.startPhone(code));
else void import('./host').then((m) => m.startHost());
