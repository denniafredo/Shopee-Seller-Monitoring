/**
 * QRIS hari ini dari qris-bca-service (QRIS_SERVICE_URL + QRIS_SERVICE_TOKEN),
 * bukan scrape sendiri ke qr.klikbca.com. Layanan itu satu-satunya yang login
 * ke akun kasir BCA (portal hanya mengizinkan satu sesi aktif), dipakai bersama
 * wa-bot-lite, dan jalan di VPS Indonesia karena portal BCA menolak IP luar
 * negeri. Di VPS Biznet: http://127.0.0.1:3310; dari luar:
 * https://<domain-qris-service>.
 *
 * Hasilnya dibentuk sama dengan fetchQrisSettlement() (bcaQris.client.js),
 * jadi controller dan frontend tidak berubah.
 */

const TIMEOUT_MS = 10 * 60 * 1000;

export function isQrisServiceEnabled() {
  return Boolean(process.env.QRIS_SERVICE_URL);
}

/** @param {{ maxAgeSec?: number }} options maxAgeSec 0 = minta baca ulang sekarang */
export async function fetchQrisFromService({ maxAgeSec } = {}) {
  const url = new URL('/api/qris', process.env.QRIS_SERVICE_URL);
  if (maxAgeSec !== undefined) url.searchParams.set('maxAge', String(maxAgeSec));

  let response;
  try {
    response = await fetch(url, {
      headers: { Authorization: `Bearer ${process.env.QRIS_SERVICE_TOKEN || ''}` },
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
  } catch (err) {
    throw new Error(`qris-bca-service tidak bisa dihubungi (${url.host}): ${err.message}`);
  }

  const body = await response.json().catch(() => null);
  if (!response.ok || !body?.ok) {
    throw new Error(body?.message || `qris-bca-service menjawab HTTP ${response.status}`);
  }
  if (body.stale) {
    // Pembacaan barunya gagal; jangan timpa cache kita dengan data lama.
    throw new Error(`Portal BCA gagal dibaca: ${body.error?.message || 'data terbaru tidak tersedia'}`);
  }

  // Layanan mengurutkan dari jam paling awal; popup menampilkan terbaru di atas.
  const transactions = [...body.transactions].reverse().map((tx) => ({
    bank: tx.issuer || 'QRIS',
    name: tx.payer || '',
    amount: tx.amount,
    rrn: tx.rrn || '',
    nmid: '',
    time: tx.time || '',
    status: 'Masuk'
  }));

  return {
    total: body.amount,
    count: body.count,
    currency: 'IDR',
    transactions,
    scrapedAt: body.fetchedAt,
    source: 'qris-bca-service (qr.klikbca.com)'
  };
}
