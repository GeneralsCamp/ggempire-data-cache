import { execFileSync } from "node:child_process";
import { isDeepStrictEqual } from "node:util";

const [before = "HEAD^", after = "HEAD"] = process.argv.slice(2);
const git = (...args) => execFileSync("git", args, { encoding: "utf8" });
const loaderPath = "config/e4k-loader.json";
const files = git("diff", "--name-only", "-z", before, after, "--", "public", loaderPath).split("\0");

function readJson(revision, file) {
    const blob = `${revision}:${file}`;
    const exists = git("ls-tree", "-r", revision, "--", file).trim();
    return exists ? JSON.parse(git("show", blob)) : undefined;
}

function describeVersion(label, oldVersion, newVersion, changed, details = "") {
    if (oldVersion !== newVersion) {
        return `${label} ${oldVersion ?? "—"} → ${newVersion ?? "—"}${details}`;
    }
    return changed ? `${label} updated${details}` : null;
}

function mobileVersion(release, versionField) {
    return release && `${release[versionField] ?? release.appVersion} / items ${release.itemVersion}`;
}

const manifestPath = "public/data/manifest.json";
const oldManifest = readJson(before, manifestPath) ?? {};
const newManifest = readJson(after, manifestPath) ?? {};
const changed = (prefix) => files.some((file) => file.startsWith(prefix));
const languages = files.flatMap((file) => {
    const code = /^public\/data\/lang\/([a-z]{2})\.json$/.exec(file)?.[1];
    return code ? [code.toUpperCase()] : [];
});
const languageDetails = languages.length > 4
    ? ` (${languages.length} languages)`
    : languages.length ? ` (${languages.join(", ")})` : "";

const lines = [
    describeVersion("Empire items", oldManifest.empire?.itemVersion, newManifest.empire?.itemVersion,
        files.includes("public/data/empire/items_latest.json")),
    describeVersion("E4K",
        mobileVersion(oldManifest.e4k, "appStoreVersion"), mobileVersion(newManifest.e4k, "appStoreVersion"),
        changed("public/data/e4k/items") || files.includes("public/data/e4k/versions.json")),
    describeVersion("Preclient",
        mobileVersion(oldManifest.preclient, "appVersion"), mobileVersion(newManifest.preclient, "appVersion"),
        changed("public/data/preclient/")),
    languages.length && describeVersion("Translations", oldManifest.language?.version, newManifest.language?.version,
        true, languageDetails),
    describeVersion("Empire DLL", oldManifest.empireDll?.version, newManifest.empireDll?.version,
        files.includes("public/data/empire/dll/ggs.dll.latest.js"))
].filter(Boolean);

if (files.includes(loaderPath)) {
    lines.push(describeVersion("Discovered E4K loader",
        mobileVersion(readJson(before, loaderPath), "loaderVersion"),
        mobileVersion(readJson(after, loaderPath), "loaderVersion"), true));
}

const appStorePath = "public/data/e4k/appstore.json";
if (files.includes(appStorePath) && oldManifest.e4k?.appStoreVersion === newManifest.e4k?.appStoreVersion &&
    !isDeepStrictEqual(readJson(before, appStorePath), readJson(after, appStorePath))) {
    lines.push("E4K App Store details updated");
}

const e4kAssets = files.filter((file) => file.startsWith("public/assets/e4k/"));
if (e4kAssets.length) lines.push(`E4K images updated (${e4kAssets.length} changed files)`);
const assets = files.filter((file) => file.startsWith("public/assets/") && !file.startsWith("public/assets/e4k/"));
if (assets.length) lines.push(`Images and icons updated (${assets.length} changed files)`);

const eventsPath = "public/events/event-plans.json";
if (files.includes(eventsPath)) {
    const oldEvents = readJson(before, eventsPath);
    const newEvents = readJson(after, eventsPath);
    const sources = ["empire", "e4k"].filter((source) =>
        !isDeepStrictEqual(oldEvents?.[source], newEvents?.[source])
    );
    const details = sources.map((source) => source === "e4k" ? "E4K" : "Empire").join(", ");
    lines.push(`Event calendar updated${details ? ` (${details})` : ""}`);
}

if (lines.length) {
    console.log("### Cache changes\n");
    for (const line of lines) console.log(`- ${line}`);
}
