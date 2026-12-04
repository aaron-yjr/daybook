import { Router, type CookieOptions } from "express";
import { rateLimit } from "express-rate-limit";
import { decodeIdToken, generateCodeVerifier, generateState, Google } from "arctic";
import { HttpError } from "./http-error";
import { send } from "./send";
import { applyChanges } from "./changes-repo";
import { sampleChanges } from "./sample-data";
import { createGuestUser, createSession, deleteSession, getSessionUser, upsertGoogleUser } from "./users-repo";

const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI } = process.env;
if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !GOOGLE_REDIRECT_URI) {
    throw new Error("Missing GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET or GOOGLE_REDIRECT_URI");
}
const google = new Google(GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI);
const FRONTEND_ORIGIN = process.env.FRONTEND_ORIGIN ?? "http://localhost:3000";

export const SESSION_COOKIE = "session";

const cookieBase: CookieOptions = {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
};
const flowCookie: CookieOptions = { ...cookieBase, maxAge: 10 * 60 * 1000 };

export const authRouter = Router();

const guestLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: Number(process.env.GUEST_SIGN_INS_PER_HOUR ?? 10),
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (req, res, next) => {
        next(new HttpError(429, "Too many guest sign-ins. Try again later."));
    },
});

authRouter.get("/google", (req, res) => {
    const state = generateState();
    const codeVerifier = generateCodeVerifier();
    const url = google.createAuthorizationURL(state, codeVerifier, ["openid", "email", "profile"]);
    res.cookie("oauth_state", state, flowCookie);
    res.cookie("oauth_code_verifier", codeVerifier, flowCookie);
    res.redirect(url.toString());
});

authRouter.get("/google/callback", async (req, res) => {
    const { code, state } = req.query;
    const storedState = req.cookies.oauth_state;
    const codeVerifier = req.cookies.oauth_code_verifier;
    res.clearCookie("oauth_state", cookieBase);
    res.clearCookie("oauth_code_verifier", cookieBase);

    if (
        typeof code !== "string" ||
        typeof state !== "string" ||
        typeof storedState !== "string" ||
        typeof codeVerifier !== "string" ||
        state !== storedState
    ) {
        throw new HttpError(400, "Invalid sign-in request");
    }

    const tokens = await google.validateAuthorizationCode(code, codeVerifier);
    const claims = decodeIdToken(tokens.idToken()) as { sub: string; email: string; name?: string };

    const user = await upsertGoogleUser(claims.sub, claims.email, claims.name ?? null);
    const session = await createSession(user.id);
    res.cookie(SESSION_COOKIE, session.id, { ...cookieBase, expires: session.expiresAt });
    res.redirect(FRONTEND_ORIGIN);
});

authRouter.post("/guest", guestLimiter, async (req, res) => {
    const user = await createGuestUser();
    await applyChanges(sampleChanges(), user.id);
    const session = await createSession(user.id);
    res.cookie(SESSION_COOKIE, session.id, { ...cookieBase, expires: session.expiresAt });
    send(res, user, 201);
});

authRouter.get("/me", async (req, res) => {
    const sessionId = req.cookies[SESSION_COOKIE];
    const user = sessionId ? await getSessionUser(sessionId) : undefined;
    if (!user) throw new HttpError(401, "Not signed in");
    send(res, user);
});

authRouter.post("/signout", async (req, res) => {
    const sessionId = req.cookies[SESSION_COOKIE];
    if (sessionId) await deleteSession(sessionId);
    res.clearCookie(SESSION_COOKIE, cookieBase);
    res.sendStatus(204);
});
