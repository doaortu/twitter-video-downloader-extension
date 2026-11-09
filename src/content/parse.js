export default function (response) {
  const instructions = findV2(response, "instructions");
  if (!instructions) {
    return false;
  }
  const [parsedTweets, err] = tryOrError(() => parseInstructions(instructions));
  if (err) {
    console.error(err);
    return false;
  }

  return parsedTweets;
}

/**
 *
 * @param {any[]} instructions
 */
function parseInstructions(instructions) {
  const resultMap = {};
  const pinnedTweet = instructions.find(i => i.type == "TimelinePinEntry") 
  if (pinnedTweet) {
    const res = parseTweet(pinnedTweet?.entry?.content?.itemContent?.tweet_results?.result)
    if (res) {
      resultMap[res.id] = res
    }
  }
  const tweetsData = instructions.find((i) => i.type == "TimelineAddEntries");
  if (!tweetsData) {
    return resultMap;
  }

  tweetsData.entries.forEach((tweet) => {
    const data = tweet?.content?.itemContent?.tweet_results?.result;
    if (data?.legacy && "retweeted_status_result" in data?.legacy) {
      const res = parseTweet(data?.legacy?.retweeted_status_result?.result);
      if (!res) {
        return;
      }
      resultMap[res.id] = res;
    } else if (data?.tweet) {
      const res = parseTweet(data?.tweet);
      if (!res) {
        return;
      }
      resultMap[res.id] = res;
    } else if (data === undefined) {
      // conversatoin tweets and profile media tabs
      if (tweet?.content?.items) {
        tweet?.content?.items?.forEach((item) => {
          const res = parseTweet(item?.item?.itemContent?.tweet_results?.result);
          if (!res) {
            return;
          }
          resultMap[res.id] = res;
        });
      } else {
        // console.log('unparsed: ', tweet)
      }
    } else {
      const res = parseTweet(data);
      if (!res) {
        // console.log("generic data not parsed: ", data);
        return;
      }
      resultMap[res.id] = res;
    }
  });

  return resultMap;
}

function parseTweet(tweet) {
  if (!tweet?.legacy?.extended_entities) return false;
  // console.log(tweet)
  return {
    id: tweet?.rest_id,
    type: "media",
    text: textify(tweet?.legacy),
    media: parseMedia(tweet?.legacy?.extended_entities),
    account: {
      avatar:
        tweet?.core?.user_results?.result?.legacy?.profile_image_url_https,
      username: tweet?.core?.user_results?.result?.legacy?.screen_name,
      fullName: tweet["core"]["user_results"]["result"]["legacy"]["name"],
    },
    stats: {
      comments: tweet?.legacy?.reply_count ?? 0,
      repost: tweet?.legacy?.retweet_count ?? 0,
      like: tweet["legacy"]["favorite_count"],
      view: 0,
    },
  };
}

// function parseRetweet(tweet) {
//   return {
//     id: tweet['rest_id'],
//     type: 'media',
//     text: textify(tweet['legacy']),
//     media: parseMedia(tweet['legacy']['extended_entities']),
//     account: {
//       avatar: tweet['core']['user_results']['result']['legacy']['profile_image_url_https'],
//       username: tweet['core']['user_results']['result']['legacy']['screen_name'],
//       fullName: tweet['core']['user_results']['result']['legacy']['name']
//     },
//     stats: {
//       comments: tweet['legacy']['reply_count'],
//       repost: tweet['legacy']['retweet_count'],
//       like: tweet['legacy']['favorite_count'],
//       view: 0
//     }
//   }
// }

function parseMedia(extended_entities) {
  if (!extended_entities) return [];
  /** @type {any[]} */
  const medias = extended_entities.media;
  return medias.filter(onlyVideoAndPhoto).map((media) => {
    return {
      id: media.id_str,
      type: media.type,
      media_url:
        media.type == "photo" ? media.media_url_https : extractVideoUrl(media),
    };
  });
}

function extractVideoUrl(media) {
  const video = media.video_info.variants
    .filter(function (variant) {
      return variant.content_type === "video/mp4";
    })
    .sort(function (first, second) {
      return second.bitrate - first.bitrate;
    })
    .shift();

  return video.url;
}

function findV2(source, key) {
  if (!source) {
    return false;
  }

  if (typeof source !== "object") {
    return false;
  }

  if (typeof source[key] !== "undefined") {
    return source[key];
  } else {
    const objKeys = Object.keys(source);
    for (let i = 0; i < objKeys.length; i++) {
      const found = findV2(source[objKeys[i]], key);
      if (found) return found;
    }
  }

  return false;
}

function find(source, key, list = []) {
  if (!source) {
    return list;
  }

  if (typeof source !== "object") {
    return list;
  }

  if (typeof source[key] !== "undefined") {
    list.push(source);
  } else {
    Object.values(source).forEach(function (deep) {
      list.push(...find(deep, key));
    });
  }

  return list;
}

function extractId(entity) {
  return entity.id_str || entity.conversation_id_str;
}

const defaultAvatar = {
  avatar: "https://i.ibb.co.com/ZXd5bJF/default-avatar.webp",
  username: "reserved_anon",
  fullName: "Uknown Sender",
};

function textify(entity) {
  const entityId = entity.id_str || entity.conversation_id_str;

  if (!entity.full_text) {
    return entityId;
  }

  let text = entity.full_text;

  if (!text) {
    text = entityId;
  }

  return text;
}

function onlyVideoAndPhoto(media) {
  return ["video", "animated_gif", "photo"].indexOf(media.type) > -1;
}

function checkMediaHasVideo(media) {
  return media.type === "video" || media.type === "animated_gif";
}

function tryOrError(fn) {
  try {
    return [fn(), null];
  } catch (e) {
    return [null, e];
  }
}
