import { isInviteOnly } from "@/lib/auth";
import { LoginForm } from "./LoginForm";

export const dynamic = "force-dynamic";

export default function LoginPage() {
  return <LoginForm inviteRequired={isInviteOnly()} />;
}
