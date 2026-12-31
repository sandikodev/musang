export const base = import.meta.env.BASE_URL.replace(/\/$/, "");
export const site = "https://sandikodev.github.io";

export const links = {
  repo: "https://github.com/sandikodev/musang",
  wiki: "https://github.com/sandikodev/musang/wiki",
  discussions: "https://github.com/sandikodev/musang/discussions",
  trialBuild: "https://github.com/sandikodev/musang/actions/workflows/trial-build.yml",
  sandikodev: "https://sandikodev.github.io/",
  muse: "https://muse.ai",
} as const;
