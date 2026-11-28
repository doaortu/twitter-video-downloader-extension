import { warn } from "./debug";

/*
 * X timeline schema snapshot (2026-11):
 *   instructions[].__typename / .type
 *   entries[].content.content.tweet_results.result
 *   tweet.details.full_text / created_at_ms
 *   tweet.counts.*
 *   tweet.media_entities2
 *   tweet.legacy.retweeted_status_results
 * Older shapes are kept as fallbacks in the helpers below.
 */
let warnedEmptyParse = false;

export function hasTimeline(response) {
  return !!findV2(response, "instructions");
}

export function hasTweetResults(response) {
  return !!findV2(response, "tweet_results");
}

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
  if (parsedTweets && Object.keys(parsedTweets).length === 0 && !warnedEmptyParse) {
    warnedEmptyParse = true;
    const first = instructions[0] ?? {};
    warn(
      "no media tweets parsed. instruction types:",
      instructions.map((i) => i.type ?? i.__typename),
      "first instruction keys:",
      Object.keys(first)
    );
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

  const pinnedTweet = instructions.find(
    (i) => instructionType(i) === "TimelinePinEntry"
  );
  if (pinnedTweet) {
    addTweet(entryTweetResult(pinnedTweet?.entry));
  }
  const tweetsData = instructions.find(
    (i) => instructionType(i) === "TimelineAddEntries"
  );
  if (!tweetsData) {
    return resultMap;
  }

  tweetsData.entries.forEach((tweet) => {
    const data = entryTweetResult(tweet);
    if (data !== undefined) {
      addTweet(data);
      return;
    }
    // conversation tweets and profile media tabs
    if (tweet?.content?.items) {
      tweet.content.items.forEach((item) => {
        addTweet(itemTweetResult(item));
      });
    }
  });

  return resultMap;
}

// X has used both `type` and `__typename` for timeline instruction types.
function instructionType(instruction) {
  return instruction?.type ?? instruction?.__typename;
}

// Timeline entries used `content.itemContent`; newer responses use
// `content.content` (TimelineTimelineItem).
function entryTweetResult(entry) {
  return (
    entry?.content?.itemContent?.tweet_results?.result ??
    entry?.content?.content?.tweet_results?.result
  );
}

// Conversation modules wrap the item one level deeper.
function itemTweetResult(item) {
  return (
    item?.item?.itemContent?.tweet_results?.result ??
    item?.item?.content?.tweet_results?.result ??
    item?.item?.content?.content?.tweet_results?.result
  );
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
 * legacy.retweeted_status_result(s). Unwrap them until we reach the actual tweet.
 */
function unwrapTweet(result) {
  let tweet = result;
  for (let i = 0; tweet && i < 5; i++) {
    if (tweet.__typename === "TweetWithVisibilityResults" && tweet.tweet) {
      tweet = tweet.tweet;
    } else if (tweet.tweet && !tweet.legacy) {
      tweet = tweet.tweet;
    } else {
      const retweet =
        tweet.legacy?.retweeted_status_result ??
        tweet.legacy?.retweeted_status_results;
      const inner = Array.isArray(retweet)
        ? retweet[0]
        : retweet?.result ?? retweet?.tweet ?? retweet;
      if (inner && inner !== tweet) {
        tweet = inner;
        continue;
      }
      break;
    }
  }
  return tweet;
}

function parseTweet(tweet) {
  const media = mediaOf(tweet);
  if (!media.length) return false;

  const legacy = tweet?.legacy ?? {};
  const details = tweet?.details ?? {};
  const counts = tweet?.counts ?? legacy;
  // X moved user fields from legacy to core/avatar (2025+ API shape).
  const user = tweet?.core?.user_results?.result;
  const userLegacy = user?.legacy;
  return {
    id: tweet?.rest_id,
    type: "media",
    text: textify(tweet),
    created_at: toISOString(
      details.created_at_ms ?? legacy.created_at ?? tweet?.created_at
    ),
    media: parseMedia(media),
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
      comments: counts.reply_count ?? legacy.reply_count ?? 0,
      repost: counts.retweet_count ?? legacy.retweet_count ?? 0,
      like: counts.favorite_count ?? legacy.favorite_count ?? 0,
      view: Number(tweet?.views?.count ?? legacy.view_count ?? 0),
    },
  };
}

// Media lives in `media_entities2` in the newer API and in
// `legacy.extended_entities.media` in the older one.
function mediaOf(tweet) {
  const media =
    tweet?.media_entities2 ??
    tweet?.legacy?.extended_entities?.media ??
    tweet?.extended_entities?.media ??
    tweet?.media;
  return Array.isArray(media) ? media : [];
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

function parseMedia(medias) {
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
    return undefined;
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

/**
 * Converts X's "Wed Apr 08 21:03:27 +0000 2026" to a sortable ISO string.
 * Falls back to the raw value if it cannot be parsed.
 */
function toISOString(createdAt) {
  if (createdAt === undefined || createdAt === null || createdAt === "") {
    return undefined;
  }
  if (typeof createdAt === "string" && /^\d+$/.test(createdAt)) {
    createdAt = Number(createdAt);
  }
  const date = new Date(createdAt);
  if (isNaN(date.getTime())) {
    return createdAt;
  }
  return date.toISOString();
}

function textify(tweet) {
  const text =
    tweet?.details?.full_text ??
    tweet?.legacy?.full_text ??
    tweet?.full_text;
  if (text) {
    return text;
  }
  return (
    tweet?.rest_id ??
    tweet?.legacy?.id_str ??
    tweet?.legacy?.conversation_id_str
  );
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
