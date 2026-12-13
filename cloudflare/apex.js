export default {
  fetch(request) {
    const url = new URL(request.url);
    url.protocol = "https:";
    url.host = "www.alexpruteanu.cloud";
    return Response.redirect(url.href, 308);
  },
};
