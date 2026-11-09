export default function (callback) {
  const observer = new MutationObserver(function (mutations) {
    mutations.forEach(function (mutation) {
      mutation.addedNodes.forEach(function ($element) {
        if ($element instanceof HTMLElement === false) {
          return false;
        }
        if ($element.nodeName === "IMG") {
          if($element.getAttribute('src').includes('/profile_images/')) {
            return false;
          }
          
          // tweeet detail or fullscreen view
          const $container = $element.closest(
            "article[role='article'], div[aria-modal='true']"
          );
          if ($container) {
            const $anchorEl = $container.querySelectorAll("a[href*='\/status\/']")[0];
            // console.log($element, $anchorEl)
            const $group = $container.querySelector(
              "[role='group']:last-child"
            );
            if ($group) {
              callback({
                postID: extractPostID($anchorEl),
                $image: $element,
                $group: $group,
              });
            }
          }
        }
      });
    });
  });
  observer.observe(document, { childList: true, subtree: true });
}

function extractPostID(anchorEl) {
  let href;
  // if no anchor element, that means we on Post modal preview
  if(!anchorEl) {
    href = window.location.href
  } else {
    href = "https://x.com" + anchorEl.getAttribute('href')
  }

  const url = new URL(href)
  if(!url.pathname.includes('status')) {
    //console.log(`failed to parse post id on url: ${href}`)
    return false
  }
  return url.pathname.split('/')[3]
}