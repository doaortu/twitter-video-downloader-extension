import { debug } from "./debug";

const API_URL_REGEX = /(api\.)?(twitter|x)\.com\/(i\/api\/)?(2|graphql|1\.1)\//i;

function shouldIntercept(url) {
  return typeof url === "string" && API_URL_REGEX.test(url);
}

function handleResponse(response, callback, requestUrl) {
  try {
    // Clone before the page reads the body.
    response
      .clone()
      .json()
      .then((data) => {
        try {
          callback(data, requestUrl);
        } catch (e) {
          debug("failed to parse API response", e);
        }
      })
      .catch(() => {});
  } catch (e) {
    debug("failed to parse API response", e);
  }
}

export default function (callback) {
  hookXHR(callback);
  hookFetch(callback);
}

function hookXHR(callback) {
  const xhrOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (_, requestUrl) {
    if (shouldIntercept(requestUrl)) {
      const xhrSend = this.send;
      this.send = function () {
        const xhrStateChange = this.onreadystatechange;
        this.onreadystatechange = function () {
          const { readyState, responseText } = this;
          if (readyState === XMLHttpRequest.DONE && responseText) {
            try {
              callback(JSON.parse(responseText), requestUrl);
            } catch (e) {
              debug("failed to parse API response", e);
            }
          }
          if (xhrStateChange) {
            return xhrStateChange.apply(this, arguments);
          }
        };
        return xhrSend.apply(this, arguments);
      };
    }
    return xhrOpen.apply(this, arguments);
  };
}

function hookFetch(callback) {
  if (typeof window.fetch !== "function") {
    return;
  }
  const originalFetch = window.fetch;
  window.fetch = function (...args) {
    const input = args[0];
    const requestUrl =
      typeof input === "string" ? input : input && input.url ? input.url : "";

    const promise = originalFetch.apply(this, args);
    if (!shouldIntercept(requestUrl)) {
      return promise;
    }

    return promise.then((response) => {
      handleResponse(response, callback, requestUrl);
      return response;
    });
  };
}
