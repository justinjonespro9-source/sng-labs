import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { PrismaAdapter } from "@auth/prisma-adapter";
import type { UserRole } from "@prisma/client";
import { isAllowedEmail, roleForAllowedEmail } from "@/lib/auth/allowlist";
import { getGoogleAuthConfig } from "@/lib/auth/google-config";
import { prisma } from "@/lib/prisma";

const googleAuth = getGoogleAuthConfig();

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(prisma),
  session: { strategy: "jwt" },
  providers: [
    Google({
      clientId: googleAuth.clientId,
      clientSecret: googleAuth.clientSecret,
      // Force the Google account chooser so a logged-in personal Gmail (e.g. Slice Won)
      // is not silently reused when the operator needs admin@snglabs.com.
      authorization: {
        params: {
          prompt: "select_account",
        },
      },
    }),
  ],
  // Auth.js derives callback URLs from the request host unless AUTH_URL is set.
  // Local Phase 1A review expects AUTH_URL=http://localhost:3001.
  pages: { signIn: "/sign-in" },
  callbacks: {
    signIn({ account, profile, user }) {
      if (account?.provider !== "google") return false;
      const email = profile?.email ?? user.email;
      return profile?.email_verified === true && isAllowedEmail(email);
    },
    authorized({ auth: session, request }) {
      if (!request.nextUrl.pathname.startsWith("/command-center")) return true;
      return Boolean(session?.user && isAllowedEmail(session.user.email));
    },
    jwt({ token, user }) {
      if (user) token.role = roleForAllowedEmail(user.email) as UserRole;
      return token;
    },
    session({ session, token }) {
      if (session.user) {
        session.user.id = token.sub ?? "";
        session.user.role = (token.role ?? "VIEWER") as UserRole;
      }
      return session;
    },
  },
  events: {
    async signIn({ user }) {
      if (!user.id || !user.email) return;
      await prisma.user.update({
        where: { id: user.id },
        data: { role: roleForAllowedEmail(user.email) as UserRole },
      });
      await prisma.auditEvent.create({
        data: { actorId: user.id, action: "auth.sign_in", entityType: "User", entityId: user.id },
      });
    },
  },
});
