// Ambient declaration so the project type-checks before `npm install xlsx`.
// After installing xlsx, its own types provide full typing; this just keeps the
// dynamic import() from failing type resolution when the package is absent.
declare module "xlsx";
