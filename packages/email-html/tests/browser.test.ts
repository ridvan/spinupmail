import { prepareEmailHtmlForRender } from "../src/browser";
import type { PrepareEmailHtmlOptions } from "../src/browser";

const render = (
  html: string,
  options: Partial<PrepareEmailHtmlOptions> = {}
) => {
  const { fragment, remoteContentBlocked } = prepareEmailHtmlForRender({
    html,
    ownerDocument: document,
    allowRemoteContent: false,
    allowStyles: true,
    ...options,
  });
  const container = document.createElement("div");
  container.append(fragment);
  return {
    html: container.innerHTML,
    body: container.querySelector("body")!,
    remoteContentBlocked,
  };
};

const REMOTE_HTML: Array<[string, string]> = [
  ["https URL", `<img src="https://tracker.test/p">`],
  ["uppercase scheme", `<img src="HTTPS://tracker.test/p">`],
  ["protocol-relative URL", `<img src="//tracker.test/p">`],
  ["backslash host", `<img src="/\\tracker.test/p">`],
  ["double backslash host", `<img src="\\\\tracker.test/p">`],
  ["line break in the scheme", `<img src="ht&#10;tps://tracker.test/p">`],
  ["tab before the host", `<img src="/&#9;/tracker.test/p">`],
  ["background attribute", `<table background="//tracker.test/p"></table>`],
  ["srcset", `<img srcset="//tracker.test/p 1x">`],
  [
    "srcset after a safe entry",
    `<img srcset="/a 1x, HTTPS://tracker.test/p 2x">`,
  ],
  ["css url()", `<p style="background:url(https://tracker.test/p)">x</p>`],
  [
    "css protocol-relative url()",
    `<p style="background:url(//tracker.test/p)">x</p>`,
  ],
  ["css quoted url()", `<p style="background:url('//tracker.test/p')">x</p>`],
  [
    "css image-set()",
    `<p style="background:image-set('https://tracker.test/p' 1x)">x</p>`,
  ],
  [
    "css -webkit-image-set()",
    `<p style="background:-webkit-image-set(url(https://tracker.test/p) 1x)">x</p>`,
  ],
  [
    "css escaped url()",
    `<p style="background:u\\72l('https://tracker.test/p')">x</p>`,
  ],
  [
    "css escaped image-set()",
    `<p style="background:im\\61ge-set('https://tracker.test/p' 1x)">x</p>`,
  ],
  [
    "css escaped host",
    `<p style="background:url(\\2f\\2ftracker.test/p)">x</p>`,
  ],
  [
    "css custom property",
    `<p style="--x:url(https://tracker.test/p);background:var(--x)">x</p>`,
  ],
  ["css list marker", `<ul style="list-style:url(//tracker.test/p)"></ul>`],
  [
    "style element",
    `<style>p{background:url(//tracker.test/p)}</style><p>x</p>`,
  ],
  [
    "style element image-set()",
    `<style>p{background:image-set("https://tracker.test/p" 1x)}</style>`,
  ],
  [
    "nested media rule",
    `<style>@media all{p{background:url(//tracker.test/p)}}</style>`,
  ],
  ["css import", `<style>@import "https://tracker.test/p.css";</style>`],
  [
    "css font",
    `<style>@font-face{font-family:x;src:url(https://tracker.test/p)}</style>`,
  ],
];

describe("prepareEmailHtmlForRender", () => {
  describe.each([true, false])("with allowStyles %s", allowStyles => {
    it.each(REMOTE_HTML)("blocks remote content in a %s", (_label, html) => {
      expect(render(html, { allowStyles }).html).not.toMatch(/tracker/i);
    });
  });

  it("reports whether remote content was blocked", () => {
    expect(render(`<img src="HTTPS://tracker.test/p">`)).toMatchObject({
      remoteContentBlocked: true,
    });
    expect(
      render(`<p style="background:url(//tracker.test/p)">x</p>`)
    ).toMatchObject({ remoteContentBlocked: true });
    expect(render(`<img src="/api/a"><p>text</p>`)).toMatchObject({
      remoteContentBlocked: false,
    });
  });

  it("keeps remote content once it is allowed", () => {
    const { html, remoteContentBlocked } = render(
      `<img src="https://cdn.test/a.png" srcset="https://cdn.test/b.png 2x"><p style="color:red;background:url(https://cdn.test/c.png)">x</p>`,
      { allowRemoteContent: true }
    );

    expect(html).toContain(`src="https://cdn.test/a.png"`);
    expect(html).toContain(`srcset="https://cdn.test/b.png 2x"`);
    expect(html).toContain("url(https://cdn.test/c.png)");
    expect(remoteContentBlocked).toBe(false);
  });

  it("removes scripts, handlers and unsafe URLs", () => {
    const { html } = render(
      `<script>alert(1)</script><p onclick="alert(1)">x</p><a href="javascript:alert(1)">y</a><img src="javascript:alert(1)"><iframe src="/x"></iframe><p style="width:expression(alert(1));behavior:url(/x);color:red">z</p>`,
      { allowRemoteContent: true }
    );

    expect(html).not.toMatch(/alert|onclick|iframe|behavior|javascript/i);
    expect(html).toContain("color:red");
  });

  it("keeps an email's own styling only when styles are allowed", () => {
    const html = `<style>.a{color:red}</style><p class="a" style="margin:0">x</p>`;

    expect(render(html).html).toContain(".a{color:red}");
    expect(render(html).body.innerHTML).toContain(
      `<p class="a" style="margin:0">`
    );
    expect(render(html, { allowStyles: false }).body.innerHTML.trim()).toBe(
      "<p>x</p>"
    );
  });

  it("maps internal URLs and removes unresolved cid: ones", () => {
    const { body } = render(
      `<img src="/api/a"><img src="cid:b"><p style="background:url(/api/c)">x</p>`,
      { resolveInternalUrl: url => `https://api.test${url}` }
    );

    expect(body.innerHTML).toContain(`src="https://api.test/api/a"`);
    expect(body.innerHTML).toContain("url(https://api.test/api/c)");
    expect(body.innerHTML).not.toContain("cid:");
  });

  it("keeps data URLs, and blob URLs only on request", () => {
    const html = `<img src="data:image/png;base64,AA==" ><img src="blob:https://app.test/1">`;

    expect(render(html).html).toContain("data:image/png;base64,AA==");
    expect(render(html).html).not.toContain("blob:");
    expect(render(html, { allowBlobUrls: true }).html).toContain("blob:");
  });

  it("opens external links in a new tab without a referrer", () => {
    const { body } = render(
      `<a href="HTTPS://site.test">a</a><a href="mailto:a@b.test">b</a>`
    );
    const [external, mail] = body.querySelectorAll("a");

    expect(external?.target).toBe("_blank");
    expect(external?.rel).toBe("noopener noreferrer nofollow");
    expect(mail?.hasAttribute("target")).toBe(false);
  });
});
