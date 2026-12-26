// 由 test_api.py 使用临时数据库、禁用 Raw Input 的本机服务启动。
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const base = process.argv[2];

async function checkUI(browser) {
  const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (msg) => { if (msg.type() === "error") console.error(msg.text()); });
  const view = (name) => page.click(`[data-view="view-${name}"]`);
  const ready = () => page.waitForSelector("#cs2SaveProfileBtn:enabled", { state: "attached" });
  const screenshot = async (name) => {
    if (process.env.SENSCORE_SCREENSHOTS) {
      await page.screenshot({ path: `${process.env.SENSCORE_SCREENSHOTS}/${name}.png`, fullPage: true, animations: "disabled" });
    }
  };

  await page.goto(base);
  await ready();
  await screenshot("arena");
  await page.click('[data-sdpi="1600"]');
  await ready();
  assert.equal(await page.inputValue("#arenaHwDpiInput"), "800");
  assert.match(await page.textContent("#arenaDpiFeelInfo"), /2\.00×/);
  await page.keyboard.press("Shift+BracketRight");
  await ready();
  assert.equal(await page.inputValue("#arenaSensInput"), "1.01");

  await view("cs2");
  await page.fill("#cs2SensInput", "");
  assert.equal(await page.isDisabled("#cs2SaveProfileBtn"), true);
  assert.equal(await page.isDisabled("#cs2ExportBtn"), true);
  assert.equal(await page.isDisabled("#cs2CopyCmdBtn"), true);
  await page.selectOption("#cs2ResSelect", "1280x960");
  await page.fill("#cs2MyawInput", "0.0165");
  await page.fill("#cs2SensInput", "1.25");
  await page.click('[data-zmode="classic_1"]');
  await ready();
  assert.equal(await page.textContent("#kpiCm"), "27.71");
  await screenshot("studio");
  page.once("dialog", (dialog) => dialog.accept("烟雾测试 · 4:3"));
  await Promise.all([
    page.waitForResponse((r) => r.url() === base + "/api/profiles" && r.request().method() === "POST" && r.ok()),
    page.click("#cs2SaveProfileBtn"),
  ]);

  await view("converter");
  await page.click("#convSyncCs2Btn");
  await page.selectOption("#convDstGame", "r6s");
  await page.selectOption("#convDstMult", "0.002");
  await page.fill("#convDstDpi", "1200");
  await page.fill("#convDstFov", "82");
  await page.click('[data-m="mdh_0"]');
  await page.waitForSelector("#convSwapBtn:enabled");
  assert.equal(await page.inputValue("#convSrcYaw"), "0.0165");
  assert.equal(await page.inputValue("#convSrcAr"), String(4/3));
  assert.match(await page.textContent("#convStepMeta"), /%/);
  await screenshot("converter");
  await page.click("#convSwapBtn");
  await page.waitForSelector("#convSwapBtn:enabled");
  assert.equal(await page.inputValue("#convSrcMult"), "0.002");
  assert.equal(await page.inputValue("#convSrcFov"), "82");
  assert.equal(await page.inputValue("#convDstYaw"), "0.0165");
  assert.equal(await page.inputValue("#convDstAr"), String(4/3));
  assert.equal(await page.textContent("#convOutSens"), "1.2500");
  await page.fill("#convSrcDpi", "");
  assert.equal(await page.isDisabled("#convCopyBtn"), true);
  assert.equal(await page.isDisabled("#convSwapBtn"), true);

  await view("profiles");
  await page.waitForSelector(".profile-item.amber");
  assert.match(await page.textContent(".profile-item.amber"), /烟雾测试/);
  await screenshot("profiles");
  await page.click('[data-try-prof="cs2-balanced"]');
  await ready();
  assert.equal(await page.inputValue("#arenaSensInput"), "1");
  await page.reload();
  await ready();
  assert.equal(await page.inputValue("#arenaSensInput"), "1.25");
  assert.equal(await page.inputValue("#arenaHwDpiInput"), "800");
  assert.equal(await page.inputValue("#arenaDpiInput"), "1600");
  assert.equal(await page.inputValue("#cs2ResSelect"), "1280x960");
  assert.equal(await page.inputValue("#cs2MyawInput"), "0.0165");
  assert.equal(await page.inputValue("#cs2ZoomInput"), "1");
  await view("profiles");
  await page.click('[data-load-prof="cs2-balanced"]');
  await page.waitForSelector("#view-cs2.active");
  await ready();
  assert.equal(await page.inputValue("#cs2ResSelect"), "1920x1080");
  assert.deepEqual(errors, []);
}

(async () => {
  const browser = await chromium.launch({ channel: "msedge", headless: true, args: ["--use-angle=swiftshader"] });
  try {
    await checkUI(browser);
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
