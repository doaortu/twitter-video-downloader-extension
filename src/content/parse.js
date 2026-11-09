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
  const addTweet = (result) => {
    const res = parseTweetResult(result);
    if (res) {
      resultMap[res.id] = res;
    }
  };

  const pinnedTweet = instructions.find(i => i.type == "TimelinePinEntry")
  if (pinnedTweet) {
    addTweet(pinnedTweet?.entry?.content?.itemContent?.tweet_results?.result);
  }
  const tweetsData = instructions.find((i) => i.type == "TimelineAddEntries");
  if (!tweetsData) {
    return resultMap;
  }

  tweetsData.entries.forEach((tweet) => {
    const data = tweet?.content?.itemContent?.tweet_results?.result;
    if (data !== undefined) {
      addTweet(data);
      return;
    }
    // conversation tweets and profile media tabs
    if (tweet?.content?.items) {
      tweet.content.items.forEach((item) => {
        addTweet(item?.item?.itemContent?.tweet_results?.result);
      });
    }
  });

  return resultMap;
}

function parseTweetResult(result) {
  const tweet = unwrapTweet(result);
  if (!tweet) return false;
  try {
    return parseTweet(tweet);
  } catch (e) {
    // One malformed tweet should not drop the whole response.
    console.error("failed to parse tweet", e);
    return false;
  }
}

/**
 * X wraps timeline tweets in TweetWithVisibilityResults and nested retweets in
 * legacy.retweeted_status_result. Unwrap them until we reach the actual tweet.
 */
function unwrapTweet(result) {
  let tweet = result;
  for (let i = 0; tweet && i < 5; i++) {
    if (tweet.__typename === "TweetWithVisibilityResults" && tweet.tweet) {
      tweet = tweet.tweet;
    } else if (tweet.tweet && !tweet.legacy) {
      tweet = tweet.tweet;
    } else if (tweet.legacy?.retweeted_status_result?.result) {
      tweet = tweet.legacy.retweeted_status_result.result;
    } else {
      break;
    }
  }
  return tweet;
}

function parseTweet(tweet) {
  if (!tweet?.legacy?.extended_entities) return false;
  // X moved user fields from legacy to core/avatar (2025+ API shape).
  const user = tweet?.core?.user_results?.result;
  const userLegacy = user?.legacy;
  return {
    id: tweet?.rest_id,
    type: "media",
    text: textify(tweet?.legacy),
    media: parseMedia(tweet?.legacy?.extended_entities),
    account: {
      avatar:
        user?.avatar?.image_url ??
        userLegacy?.profile_image_url_https ??
        defaultAvatar.avatar,
      username:
        user?.core?.screen_name ??
        userLegacy?.screen_name ??
        defaultAvatar.username,
      fullName:
        user?.core?.name ?? userLegacy?.name ?? defaultAvatar.fullName,
    },
    stats: {
      comments: tweet?.legacy?.reply_count ?? 0,
      repost: tweet?.legacy?.retweet_count ?? 0,
      like: tweet?.legacy?.favorite_count ?? 0,
      view: Number(tweet?.views?.count ?? tweet?.legacy?.view_count ?? 0),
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
  const medias = extended_entities?.media;
  if (!Array.isArray(medias)) return [];
  return medias
    .filter(onlyVideoAndPhoto)
    .map((media) => {
      return {
        id: media.id_str,
        type: media.type,
        media_url:
          media.type == "photo"
            ? media.media_url_https
            : extractVideoUrl(media),
      };
    })
    .filter((media) => media.media_url);
}

function extractVideoUrl(media) {
  const variants = media?.video_info?.variants;
  if (!Array.isArray(variants)) {
    return media?.media_url_https;
  }
  const video = variants
    .filter(function (variant) {
      return variant.content_type === "video/mp4";
    })
    .sort(function (first, second) {
      return (second.bitrate ?? 0) - (first.bitrate ?? 0);
    })
    .shift();

  return video?.url;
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
