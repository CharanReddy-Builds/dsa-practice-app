import { describe, expect, it } from "vitest";
import {
  assignTrack,
  classify,
  detectPlatform,
  normalizeUrl,
  parseBookmarksHtml,
} from "../../scripts/seedBookmarks.js";

describe("bookmarkParser & helpers", () => {
  it("normalizes trailing slashes and hash fragments without breaking valid paths", () => {
    expect(normalizeUrl("https://leetcode.com/problems/two-sum/")).toBe(
      "https://leetcode.com/problems/two-sum"
    );
    expect(normalizeUrl("https://leetcode.com/problems/two-sum/#approach")).toBe(
      "https://leetcode.com/problems/two-sum"
    );
    expect(
      normalizeUrl("https://leetcode.com/problems/two-sum/?envType=study#top")
    ).toBe("https://leetcode.com/problems/two-sum/?envType=study");
    expect(normalizeUrl("https://leetcode.com/")).toBe("https://leetcode.com/");
    expect(normalizeUrl("not a url")).toBe("not a url");
  });

  it("detects coding platforms cleanly", () => {
    expect(detectPlatform("leetcode.com")).toBe("leetcode");
    expect(detectPlatform("practice.geeksforgeeks.org")).toBe("gfg");
    expect(detectPlatform("www.codingninjas.com")).toBe("codingninjas");
    expect(detectPlatform("www.interviewbit.com")).toBe("interviewbit");
    expect(detectPlatform("www.pepcoding.com")).toBe("pepcoding");
    expect(detectPlatform("www.spoj.com")).toBe("spoj");
    expect(detectPlatform("cses.fi")).toBe("cses");
    expect(detectPlatform("www.hackerrank.com")).toBe("hackerrank");
    expect(detectPlatform("codingbat.com")).toBe("other");
  });

  it("deduplicates URLs across DSA Sheet and Imported branches and filters C++/Core folders", () => {
    const html = `
      <!DOCTYPE NETSCAPE-Bookmark-file-1>
      <DL>
        <DT><H3>Bookmarks Bar</H3>
        <DL>
          <DT><H3>DSA Sheet</H3>
          <DL>
            <DT><H3>STL C++</H3>
            <DL>
              <DT><H3>Vectors</H3>
              <DL><DT><A HREF="https://leetcode.com/problems/cpp-only/">C++ Vector</A></DL>
            </DL>
            <DT><H3>C++ Programming Basics</H3>
            <DL>
              <DT><H3>Pointers</H3>
              <DL><DT><A HREF="https://leetcode.com/problems/cpp-pointers/">Pointers</A></DL>
            </DL>
            <DT><H3>Core Subjects</H3>
            <DL>
              <DT><H3>OS</H3>
              <DL><DT><A HREF="https://www.geeksforgeeks.org/operating-systems/">OS Notes</A></DL>
            </DL>
            <DT><H3>Arrays & Strings</H3>
            <DL>
              <DT><H3>Prefix Sum Array</H3>
              <DL>
                <DT><A HREF="https://leetcode.com/problems/two-sum/">Two Sum</A>
                <DT><A HREF="https://www.geeksforgeeks.org/prefix-sum-array/">Prefix Sum Theory</A>
              </DL>
            </DL>
            <DT><H3>Single Level Folder</H3>
            <DL>
              <DT><A HREF="https://leetcode.com/problems/single-level/">Single Level</A>
            </DL>
          </DL>
          <DT><H3>Imported</H3>
          <DL>
            <DT><H3>DSA Sheet</H3>
            <DL>
              <DT><H3>Arrays & Strings</H3>
              <DL>
                <DT><H3>Prefix Sum Array</H3>
                <DL>
                  <DT><A HREF="https://leetcode.com/problems/two-sum/#duplicate">Two Sum Duplicate</A>
                  <DT><A HREF="">Missing Url</A>
                </DL>
              </DL>
            </DL>
          </DL>
        </DL>
      </DL>
    `;

    const parsed = parseBookmarksHtml(html);

    expect(parsed).toHaveLength(3);
    const urls = parsed.map((p) => p.url);
    expect(urls).toContain("https://leetcode.com/problems/two-sum");
    expect(urls).toContain("https://www.geeksforgeeks.org/prefix-sum-array");
    expect(urls).toContain("https://leetcode.com/problems/single-level");

    // Skipped STL C++, C++ Programming Basics, Core Subjects, and duplicate #fragment link
    expect(urls.some((u) => u.includes("cpp-"))).toBe(false);
    expect(urls.some((u) => u.includes("operating-systems"))).toBe(false);

    const singleLevel = parsed.find((p) => p.url.includes("single-level"));
    expect(singleLevel.topic).toBe("Single Level Folder");
    expect(singleLevel.pattern).toBe("Single Level Folder");
  });

  it("accurately classifies theory resources vs coding problems", () => {
    expect(classify("https://www.geeksforgeeks.org/prefix-sum-array/", "Prefix Sum")).toBe("theory");
    expect(
      classify(
        "https://practice.geeksforgeeks.org/problems/leaders-in-an-array/1",
        "Leaders in an Array"
      )
    ).toBe("problem");
    expect(classify("https://leetcode.com/problems/two-sum/", "Two Sum")).toBe("problem");
    expect(
      classify(
        "https://www.scaler.com/topics/data-structures/stacks-in-data-structure/",
        "Stacks Overview"
      )
    ).toBe("theory");
    expect(classify("https://www.youtube.com/watch?v=abc", "Video Lecture")).toBe("theory");
    expect(classify("https://leetcode.com/problems/two-sum/", "Two Sum Theory Notes")).toBe("theory");
    expect(classify("https://example.org/random", "Random Link")).toBe("unknown");
    expect(classify("invalid-url", "Broken")).toBe("unknown");
  });

  it("assigns tracks properly across live, backlog, and upcoming topics/patterns", () => {
    expect(assignTrack("Stack & Queue", "Monotonic Stack")).toBe("live");
    expect(assignTrack("Stack & Queue", "Stack & Queue Basics")).toBe("live");
    expect(assignTrack("Stack & Queue", "Doubly Ended Queue")).toBe("upcoming");

    expect(assignTrack("Arrays & Strings", "Sliding Window")).toBe("backlog");
    expect(assignTrack("Recursion & Backtracking", "N-Queens")).toBe("backlog");
    expect(assignTrack("Linked List", "Fast & Slow Pointers")).toBe("backlog");

    expect(assignTrack("Trees", "Binary Tree Traversals")).toBe("upcoming");
    expect(assignTrack("Graphs", "BFS & DFS")).toBe("upcoming");
    expect(assignTrack("Dynamic Programming", "0/1 Knapsack")).toBe("upcoming");
  });
});
