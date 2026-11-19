import { debug } from "./debug";

const ARTICLE_SELECTOR = 'article, div[aria-modal="true"]';

export default function (callback) {
  let loggedScan = false;
  const warnedContainers = new WeakSet();

  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) {
        scanNode(node);
      }
    }
  });
  observer.observe(document, { childList: true, subtree: true });

  // Catch tweets that were already rendered before the observer started.
  document.querySelectorAll(ARTICLE_SELECTOR).forEach(processContainer);

  function scanNode(node) {
    if (!(node instanceof HTMLElement)) return;
    const containers = new Set();
    const closest = node.closest(ARTICLE_SELECTOR);
    if (closest) containers.add(closest);
    if (node.matches(ARTICLE_SELECTOR)) containers.add(node);
    node.querySelectorAll(ARTICLE_SELECTOR).forEach((item) => containers.add(item));
    containers.forEach(processContainer);
  }

  function processContainer($container) {
    if (!loggedScan) {
      loggedScan = true;
      debug(
        "DOM scan:",
        document.querySelectorAll(ARTICLE_SELECTOR).length,
        "containers"
      );
    }

    // A retweet is an outer article containing the real tweet article; the
    // inner article owns the action bar, so only process that one.
    if (
      $container.matches('div[aria-modal="true"]') &&
      $container.querySelector("article")
    ) {
      return;
    }

    const $group = findActionGroup($container);
    if (!$group) {
      if (
        !$container.querySelector("article") &&
        !warnedContainers.has($container)
      ) {
        warnedContainers.add($container);
        debug("no action group:", $container.tagName, $container.className);
      }
      return;
    }

    const postID = extractPostID($container);
    if (!postID) {
      if (!warnedContainers.has($container)) {
        warnedContainers.add($container);
        debug("no post id:", $container.tagName, $container.className);
      }
      return;
    }

    const currentPostID = $group.getAttribute(
      "data-twitter-video-downloader-post-id"
    );
    const hasButton = $group.getAttribute(
      "data-twitter-video-downloader-extension"
    );

    // X reuses DOM nodes while scrolling, so remove a button that belongs to
    // the previous post before deciding whether this post needs one.
    if (hasButton && currentPostID !== String(postID)) {
      $group
        .querySelectorAll(".extension-button")
        .forEach((button) => button.remove());
      $group.removeAttribute("data-twitter-video-downloader-extension");
      $group.removeAttribute("data-twitter-video-downloader-post-id");
    }

    if ($group.getAttribute("data-twitter-video-downloader-extension")) {
      return;
    }

    callback({
      postID,
      $image: null,
      $group,
    });
  }
}

function findActionGroup($container) {
  const isArticle = $container.matches("article");
  const groups = Array.from($container.querySelectorAll("[role='group']")).filter(
    (group) => {
      if (!isArticle) return true;
      // Do not pick the action bar of a quoted tweet nested in this article.
      return group.closest("article") === $container;
    }
  );
  if (!groups.length) return null;

  // Current X uses data-engagement-action on the action bar children.
  for (const group of groups) {
    if (group.querySelectorAll("[data-engagement-action]").length >= 3) {
      return group;
    }
  }

  // Older X builds used plain buttons.
  let best = null;
  let bestScore = -1;
  groups.forEach((group) => {
    const score = group.querySelectorAll("button, [role='button']").length;
    if (score > bestScore) {
      best = group;
      bestScore = score;
    }
  });
  return bestScore >= 2 ? best : groups[groups.length - 1];
}

function extractPostID($container) {
  const timeLink = $container.querySelector("a[href*='/status/'] time");
  const anchor =
    timeLink?.closest("a") ??
    Array.from($container.querySelectorAll("a[href*='/status/']")).find(
      (link) => /\/status\/\d+/.test(link.getAttribute("href") || "")
    );

  let href;
  // If there is no status link, this is likely the fullscreen/post modal.
  if (!anchor) {
    href = window.location.href;
  } else {
    href = anchor.getAttribute("href");
    if (href.startsWith("/")) {
      href = "https://x.com" + href;
    }
  }

  try {
    const url = new URL(href, "https://x.com");
    const match = url.pathname.match(/\/status\/(\d+)/);
    return match ? match[1] : false;
  } catch (e) {
    return false;
  }
}
