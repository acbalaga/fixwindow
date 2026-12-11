import { describe, expect, it } from "vitest";
import { Tutorial } from "../src/tutorial";

describe("guided shift", () => {
  it("can be finished by doing what each step asks", () => {
    const tut = new Tutorial();
    const g = tut.game;
    const texts: string[] = [];
    for (let k = 0; k < 60 * 120 && !tut.done; k++) {
      const s = tut.step;
      if (texts.at(-1) !== s.text) texts.push(s.text);
      if (s.allow && tut.allows(s.allow.bay, s.allow.type)) {
        if (s.allow.type === "fix") g.tap(s.allow.bay);
        else g.inspect(s.allow.bay);
      }
      tut.update(g.step());
    }
    expect(tut.done).toBe(true);
    expect(texts.some((t) => t.includes("dripping"))).toBe(true);
  });
});
