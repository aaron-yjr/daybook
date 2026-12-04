import { deleteExpiredSessions, deleteStaleGuests } from "./users-repo";

const HOUR = 60 * 60 * 1000;

export async function cleanUp(): Promise<{ guests: number; sessions: number }> {
    const guests = await deleteStaleGuests();
    const sessions = await deleteExpiredSessions();
    return { guests, sessions };
}

export function startCleanup(intervalMs = HOUR): NodeJS.Timeout {
    const run = () => {
        cleanUp()
            .then(({ guests, sessions }) => {
                if (guests || sessions) {
                    console.log(`Cleanup: removed ${guests} old guests and ${sessions} expired sessions`);
                }
            })
            .catch((error) => console.error("Cleanup failed", error));
    };
    run();
    return setInterval(run, intervalMs);
}
