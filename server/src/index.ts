import { app } from "./app";
import { startCleanup } from "./cleanup";

const PORT = Number(process.env.PORT ?? 4000);

app.listen(PORT, () => {
    console.log(`App listening on port ${PORT}`);
});

startCleanup();
