import { Flash, type SP } from "@/components/ui";
import { loginAction } from "../actions";

export default async function LoginPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  return (
    <div className="card" style={{ maxWidth: 420, margin: "60px auto" }}>
      <h1>Log masuk</h1>
      <Flash sp={sp} />
      <form action={loginAction} className="stack">
        <label>E-mel<input name="email" type="email" required autoComplete="username" /></label>
        <label>Kata laluan<input name="password" type="password" required autoComplete="current-password" /></label>
        <button type="submit">Log masuk</button>
      </form>
      <p className="note">Pembangunan: jalankan <code>npm run db:seed</code> untuk mencipta akaun contoh.</p>
    </div>
  );
}
