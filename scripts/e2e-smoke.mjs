import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const PORT = 3456;
const EXTERNAL_BASE = process.env.E2E_BASE_URL || "";
const BASE = EXTERNAL_BASE || `http://127.0.0.1:${PORT}`;

function makeSamplePngBuffer() {
  const tmpPng = path.join(os.tmpdir(), `oh-smoke-${Date.now()}.png`);
  try {
    execFileSync("ffmpeg", [
      "-y",
      "-f",
      "lavfi",
      "-i",
      "color=c=0x171615:s=240x320",
      "-frames:v",
      "1",
      tmpPng,
    ]);
    return fs.readFileSync(tmpPng);
  } finally {
    if (fs.existsSync(tmpPng)) fs.unlinkSync(tmpPng);
  }
}

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error("Server did not become ready in time");
}

async function run() {
  const nextBin = path.join(process.cwd(), "node_modules", "next", "dist", "bin", "next");
  const server = EXTERNAL_BASE
    ? null
    : spawn(process.execPath, [nextBin, "start", "-p", String(PORT), "-H", "127.0.0.1"], {
        stdio: "pipe",
      });

  try {
    await waitForServer(`${BASE}/`);
    console.log("1. Landing page ready");

    const homeRes = await fetch(`${BASE}/`);
    assert.equal(homeRes.status, 200);
    const homeHtml = await homeRes.text();
    assert.ok(homeHtml.includes("4 POSES"));
    assert.ok(homeHtml.includes("OTHER HALF"));
    assert.ok(homeHtml.includes("Last Christmas"));

    const tracksRes = await fetch(`${BASE}/api/tracks`);
    assert.equal(tracksRes.status, 200);
    const tracksJson = await tracksRes.json();
    assert.equal(tracksJson.track.id, "last-christmas");
    assert.equal(tracksJson.track.title, "Last Christmas");

    const trackAudioRes = await fetch(`${BASE}/api/tracks/last-christmas`);
    assert.equal(trackAudioRes.status, 200);
    assert.equal(trackAudioRes.headers.get("content-type"), "audio/mp4");
    const audioBytes = Buffer.from(await trackAudioRes.arrayBuffer());
    assert.equal(audioBytes.length, 405757);
    console.log("2. Fixed Last Christmas soundtrack verified (download.m4a)");

    const createRes = await fetch(`${BASE}/api/sessions`, { method: "POST" });
    assert.equal(createRes.status, 201);
    const { session, creatorToken, partnerToken } = await createRes.json();
    assert.equal(session.status, "created");
    assert.equal(session.song.title, "Last Christmas");

    const unauthRes = await fetch(`${BASE}/api/sessions/${session.id}`);
    assert.equal(unauthRes.status, 403);
    console.log("3. Session creation, fixed song, & privacy check verified");

    const pngBuf = makeSamplePngBuffer();

    // Creator uploads 4 poses
    let creatorDone;
    for (let pose = 1; pose <= 4; pose++) {
      const fd = new FormData();
      fd.append("file", new Blob([pngBuf], { type: "image/png" }), `c${pose}.png`);
      fd.append("poseNumber", String(pose));
      const up = await fetch(`${BASE}/api/sessions/${session.id}/photos`, {
        method: "POST",
        headers: { "X-Booth-Token": creatorToken },
        body: fd,
      });
      assert.equal(up.status, 200);
      creatorDone = await up.json();
    }
    assert.equal(creatorDone.session.status, "waiting_for_partner");

    // Partner cannot overwrite creator's slot
    const overwriteFd = new FormData();
    overwriteFd.append("file", new Blob([pngBuf], { type: "image/png" }), "hack.png");
    overwriteFd.append("poseNumber", "1");
    overwriteFd.append("ownerRole", "creator");
    const overwriteRes = await fetch(`${BASE}/api/sessions/${session.id}/photos`, {
      method: "POST",
      headers: { "X-Booth-Token": partnerToken },
      body: overwriteFd,
    });
    assert.equal(overwriteRes.status, 403);
    console.log("4. Creator capture & overwrite protection verified");

    // Partner reads session and gets the exact same Last Christmas song
    const partnerViewRes = await fetch(`${BASE}/api/sessions/${session.id}`, {
      headers: { "X-Booth-Token": partnerToken },
    });
    assert.equal(partnerViewRes.status, 200);
    const partnerView = await partnerViewRes.json();
    assert.equal(partnerView.session.song.title, "Last Christmas");

    const signedAudioRes = await fetch(`${BASE}${partnerView.session.song.url}`);
    assert.equal(signedAudioRes.status, 200);
    assert.equal(signedAudioRes.headers.get("content-type"), "audio/mp4");
    console.log("5. Shared Last Christmas signed stream verified for partner");

    // Partner uploads 4 poses -> completed
    let lastPartnerData;
    for (let pose = 1; pose <= 4; pose++) {
      const fd = new FormData();
      fd.append("file", new Blob([pngBuf], { type: "image/png" }), `p${pose}.png`);
      fd.append("poseNumber", String(pose));
      const up = await fetch(`${BASE}/api/sessions/${session.id}/photos`, {
        method: "POST",
        headers: { "X-Booth-Token": partnerToken },
        body: fd,
      });
      assert.equal(up.status, 200);
      lastPartnerData = await up.json();
    }
    assert.equal(lastPartnerData.session.status, "completed");
    assert.equal(lastPartnerData.session.photos.length, 8);

    const mediaRes = await fetch(`${BASE}${lastPartnerData.session.photos[0].url}`);
    assert.equal(mediaRes.status, 200);
    assert.equal(mediaRes.headers.get("content-type"), "image/png");
    console.log("6. Partner completion and signed photo fetch verified");

    // MP4 Export with FFmpeg using download.m4a
    const mp4Fd = new FormData();
    mp4Fd.append("stripImage", new Blob([pngBuf], { type: "image/png" }), "strip.png");
    const mp4Res = await fetch(`${BASE}/api/sessions/${session.id}/export-mp4`, {
      method: "POST",
      headers: { "X-Booth-Token": partnerToken },
      body: mp4Fd,
    });
    assert.equal(mp4Res.status, 200);
    assert.equal(mp4Res.headers.get("content-type"), "video/mp4");
    const mp4Bytes = Buffer.from(await mp4Res.arrayBuffer());
    assert.ok(mp4Bytes.length > 10_000);
    assert.equal(mp4Bytes.subarray(4, 8).toString("ascii"), "ftyp");
    console.log(`7. MP4 export with Last Christmas verified (${mp4Bytes.length} bytes)`);

    // Delete protection + deletion cleanup
    const partnerDel = await fetch(`${BASE}/api/sessions/${session.id}`, {
      method: "DELETE",
      headers: { "X-Booth-Token": partnerToken },
    });
    assert.equal(partnerDel.status, 403);

    const creatorDel = await fetch(`${BASE}/api/sessions/${session.id}`, {
      method: "DELETE",
      headers: { "X-Booth-Token": creatorToken },
    });
    assert.equal(creatorDel.status, 200);

    const afterDel = await fetch(`${BASE}/api/sessions/${session.id}`, {
      headers: { "X-Booth-Token": creatorToken },
    });
    assert.equal(afterDel.status, 404);
    console.log("8. Deletion & cleanup verified");
  } finally {
    if (server) server.kill();
  }
}

run()
  .then(() => {
    console.log("ALL E2E CHECKS PASSED");
    process.exit(0);
  })
  .catch((err) => {
    console.error("E2E FAILED:", err);
    process.exit(1);
  });
