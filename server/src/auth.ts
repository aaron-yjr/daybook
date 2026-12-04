// Sign in with Google: the routes for each step of the OAuth flow, plus sign-out and "who am I".
import { Router, type CookieOptions } from "express";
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

// HttpOnly: page JavaScript can't read it. SameSite=Lax: not sent on requests started by other
// sites. Secure (HTTPS only) is on in production; localhost is plain http.
const cookieBase: CookieOptions = {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
};
// The two values that must survive the trip to Google and back. Ten minutes is plenty.
const flowCookie: CookieOptions = { ...cookieBase, maxAge: 10 * 60 * 1000 };

export const authRouter = Router();

// Step 1-2: the browser arrives here from the "Sign in with Google" link; send it on to Google.
authRouter.get("/google", (req, res) => {
    const state = generateState();               // proves the callback answers *our* request
    const codeVerifier = generateCodeVerifier(); // PKCE: proves the same server asked and redeems
    const url = google.createAuthorizationURL(state, codeVerifier, ["openid", "email", "profile"]);
    res.cookie("oauth_state", state, flowCookie);
    res.cookie("oauth_code_verifier", codeVerifier, flowCookie);
    res.redirect(url.toString());
});

// Step 4-8: Google sends the browser back here with ?code=...&state=...
authRouter.get("/google/callback", async (req, res) => {
    const { code, state } = req.query;
    const storedState = req.cookies.oauth_state;
    const codeVerifier = req.cookies.oauth_code_verifier;
    res.clearCookie("oauth_state", cookieBase);
    res.clearCookie("oauth_code_verifier", cookieBase);

    // Only accept the answer to the request *we* started: the state Google echoes back must match
    // the one we stored in the cookie. Otherwise someone could send us a link with their own code
    // and sign us into their account (login CSRF).
    if (
        typeof code !== "string" ||
        typeof state !== "string" ||
        typeof storedState !== "string" ||
        typeof codeVerifier !== "string" ||
        state !== storedState
    ) {
        throw new HttpError(400, "Invalid sign-in request");
    }

    // Step 5: swap the one-time code (+ our secret, inside arctic) for Google's answer.
    const tokens = await google.validateAuthorizationCode(code, codeVerifier);
    const claims = decodeIdToken(tokens.idToken()) as { sub: string; email: string; name?: string };

    // Step 6-7: find or create the user, start a session, and hand the browser its cookie.
    const user = await upsertGoogleUser(claims.sub, claims.email, claims.name ?? null);
    const session = await createSession(user.id);
    res.cookie(SESSION_COOKIE, session.id, { ...cookieBase, expires: session.expiresAt });
    res.redirect(FRONTEND_ORIGIN);
});

// "Try as guest": a brand-new user with no Google account, signed in like any other. POST, not a
// link: it creates something, and GETs can be fired by prefetchers and crawlers without a click.
authRouter.post("/guest", async (req, res) => {
    const user = await createGuestUser();
    await applyChanges(sampleChanges(), user.id);
    const session = await createSession(user.id);
    res.cookie(SESSION_COOKIE, session.id, { ...cookieBase, expires: session.expiresAt });
    send(res, user, 201);
});

// Who is signed in? The frontend calls this on load to decide between the app and a sign-in screen.
authRouter.get("/me", async (req, res) => {
    const sessionId = req.cookies[SESSION_COOKIE];
    const user = sessionId ? await getSessionUser(sessionId) : undefined;
    if (!user) throw new HttpError(401, "Not signed in");
    send(res, user);
});

// Deleting the row is what makes sign-out real: a copied cookie stops working at once.
authRouter.post("/signout", async (req, res) => {
    const sessionId = req.cookies[SESSION_COOKIE];
    if (sessionId) await deleteSession(sessionId);
    res.clearCookie(SESSION_COOKIE, cookieBase);
    res.sendStatus(204);
});
