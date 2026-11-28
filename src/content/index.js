import onRequestDone from "./xhr";
import parseRequest, { hasTimeline, hasTweetResults } from "./parse";
// import downloadVideo from "./download";
import observeDom from "./observe";
import Button from "./button.html";
import ExternalLink from "./external-link.html"
import Mustache from "mustache";
import {
  debug,
  installDebugUi,
  recordResponse,
  setVideoMap,
} from "./debug";

installDebugUi();
debug("content script loaded");

let videoMap = {};
onRequestDone(function (response, url) {
  const isTimelineUrl = /(Timeline|TweetDetail|UserTweets|SearchTimeline)/i.test(
    url || ""
  );
  if (hasTweetResults(response) || (hasTimeline(response) && isTimelineUrl)) {
    recordResponse(url, response);
  }
  const parsedTweets = parseRequest(response);
  if (parsedTweets) {
    const count = Object.keys(parsedTweets).length;
    if (count) {
      debug("parsed", count, "posts");
    }
    videoMap = { ...videoMap, ...parsedTweets }
    setVideoMap(videoMap);
  }
});

const warnedPostIDs = new Set();

observeDom(function ({ $group, postID }) {
  const findVideo = postID in videoMap
  if(!findVideo) {
    if (!warnedPostIDs.has(postID)) {
      warnedPostIDs.add(postID);
      debug("no video for DOM post", postID);
    }
  }
  const checkExtensionButton = $group.getAttribute(
    "data-twitter-video-downloader-extension"
  );
  if (findVideo && !checkExtensionButton) {
    $group.setAttribute("data-twitter-video-downloader-extension", "true");
    $group.setAttribute("data-twitter-video-downloader-post-id", postID);
    const $svg = $group.querySelector("svg");
    const { width, height } = $svg
      ? $svg.getBoundingClientRect()
      : { width: 20, height: 20 };

    const $button = document.createElement("button");
    $button.classList.add("extension-button");
    $button.setAttribute("role", "button");
    $button.setAttribute("title", "Download");
    $button.insertAdjacentHTML(
      "beforeend",
      Mustache.render(Button, {
        width,
        height,
      })
    );
    $group.appendChild($button);
    debug("button added for", postID);
    // link($group, mixedVideos[0], width, height)
    $button.addEventListener("click", async function (event) {
      event.preventDefault();
      event.stopImmediatePropagation();

      this.disabled = true;
      this.classList.add("loading");
      // for (const video of mixedVideos) {
      //   await downloadVideo(video.video, video.text);
      // }
      //
      // This script runs in the page's main world (needed to hook
      // XMLHttpRequest), so relay the request through the isolated content
      // script instead of relying on a hardcoded extension ID.
      window.postMessage(
        {
          source: "twitter-video-downloader",
          action: "download",
          payload: { data: videoMap[postID] },
        },
        "*"
      );
      this.classList.remove("loading");
      this.classList.add("success");
    });
  }
});

export function link($group, video, width, height) {
  const $link = document.createElement('a');
  $link.href = video.video
  $link.title = 'Right click and choose save link as to download'
  $link.target = '_blank'
  $link.setAttribute("download", `${video.text}.mp4`);
  $link.classList.add("extension-button");
  $link.setAttribute('role', 'button');
  $link.insertAdjacentHTML(
    "beforeend",
    Mustache.render(ExternalLink, {
      width,
      height,
    })
  );
  // $link.addEventListener('click', e => {
  //   e.preventDefault()    
  // })
  $group.appendChild($link);
}
