import onRequestDone from "./xhr";
import parseRequest from "./parse";
// import downloadVideo from "./download";
import observeDom from "./observe";
import Button from "./button.html";
import ExternalLink from "./external-link.html"
import Mustache from "mustache";

const videoList = [];
onRequestDone(function (response) {
  const requestVideos = parseRequest(response);
  if (requestVideos.length) {
    videoList.push(...requestVideos);
  }
});

observeDom(function ({ $group, $image }) {
  const findVideo = videoList.find(function (video) {
    return $image.src.indexOf(video.photo) > -1;
  });
  const checkExtensionButton = $group.getAttribute(
    "data-twitter-video-downloader-extension"
  );
  if (findVideo && !checkExtensionButton) {
    $group.setAttribute("data-twitter-video-downloader-extension", "true");
    const { width, height } = $group
      .querySelector("svg")
      .getBoundingClientRect();

    const mixedVideos = videoList
        .filter(function (v) {
          return v.entityId === findVideo.entityId;
        })
        .filter(function (value, index, self) {
          return (
            index ===
            self.findIndex(function (find) {
              return find.id === value.id;
            })
          );
        });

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
    // link($group, mixedVideos[0], width, height)
    $button.addEventListener("click", async function (event) {
      event.preventDefault();
      event.stopImmediatePropagation();

      this.disabled = true;
      this.classList.add("loading");
      let videoUrls = mixedVideos.map(vid => vid.video)
      // for (const video of mixedVideos) {
      //   await downloadVideo(video.video, video.text);
      // }
      //
      chrome.runtime.sendMessage("jgklidcgogalpfifgodfbfjegocpjehh", {
        action: 'download',
        payload: {urls: videoUrls}
      })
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
