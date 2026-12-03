import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ChatText } from "@/components/chat-text";

describe("ChatText", () => {
  it("draws bullet lines as a list and other lines as paragraphs", () => {
    const html = renderToStaticMarkup(
      <ChatText text={"We have two:\n\n• Star Jean: ₦2,000\n• Flared Jean: ₦12,000\n\nWhich one?"} />,
    );
    expect(html.match(/<li/g)).toHaveLength(2);
    expect(html).toContain("Star Jean: ₦2,000");
    expect(html).toContain("<p");
    expect(html.indexOf("We have two:")).toBeLessThan(html.indexOf("<ul"));
    expect(html.indexOf("Which one?")).toBeGreaterThan(html.indexOf("</ul>"));
  });

  it("keeps a plain message as a single paragraph", () => {
    const html = renderToStaticMarkup(<ChatText text="Hello there" />);
    expect(html).not.toContain("<ul");
    expect(html).toContain("Hello there");
  });

  it("does not run HTML typed by a customer", () => {
    const html = renderToStaticMarkup(<ChatText text={"<script>alert(1)</script>"} />);
    expect(html).not.toContain("<script>");
  });
});
