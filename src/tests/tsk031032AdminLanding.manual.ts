import assert from "node:assert/strict";
import { getAuthenticatedLandingPath, getSafeRedirectPath } from "../app/components/auth/routeAccess";
import { readFileSync } from "node:fs";

assert.equal(getAuthenticatedLandingPath("admin"), "/Admin/inventory");
assert.equal(getAuthenticatedLandingPath("user"), "/");
assert.equal(getAuthenticatedLandingPath(undefined), "/");
assert.equal(getSafeRedirectPath(null, getAuthenticatedLandingPath("admin")), "/Admin/inventory");
assert.equal(getSafeRedirectPath("/cars/1", getAuthenticatedLandingPath("admin")), "/cars/1");
assert.equal(getSafeRedirectPath("//evil.example", getAuthenticatedLandingPath("admin")), "/Admin/inventory");
const publicOnly = readFileSync("src/app/components/auth/PublicOnlyRoute.tsx", "utf8");
const loginForm = readFileSync("src/features/auth/components/LoginForm.tsx", "utf8");
assert.ok(publicOnly.includes("const fallback = getAuthenticatedLandingPath(user?.role)"));
assert.ok(loginForm.includes("const destination = getAuthenticatedLandingPath(result.session.user.role)"));
console.log(JSON.stringify({suite:"tsk031032AdminLanding",passed:8,failed:0}));
