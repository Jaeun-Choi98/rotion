import { useEffect } from "react";
import { useAuth } from "./hooks/useAuth";
import { matchPath, navigate, usePathname } from "./hooks/useRoute";
import { AdminTeamsPage } from "./pages/AdminTeamsPage";
import { AdminFilesPage } from "./pages/AdminFilesPage";
import { AdminUsersPage } from "./pages/AdminUsersPage";
import { AuthPage } from "./pages/AuthPage";
import { DocumentPage } from "./pages/DocumentPage";
import { HomePage } from "./pages/HomePage";
import { MainLayout } from "./pages/MainLayout";
import { PreviewPage } from "./pages/PreviewPage";

function Redirect({ to }: { to: string }) {
  useEffect(() => navigate(to, true), [to]);
  return null;
}

export function App() {
  const pathname = usePathname();
  const { status, user, retry } = useAuth();

  // 공개 문서는 로그인 여부와 관계없이 보여준다
  const preview = matchPath("/preview/:id", pathname);
  if (preview) return <PreviewPage docId={preview.id} />;

  if (status === "loading") return <div className="state-message">불러오는 중...</div>;
  if (status === "error") {
    return (
      <div className="state-message error" role="alert">
        서버에 연결할 수 없습니다.
        <div style={{ marginTop: "var(--space-4)" }}>
          <button type="button" className="btn" onClick={retry}>
            다시 시도
          </button>
        </div>
      </div>
    );
  }

  const authed = status === "authenticated";

  if (pathname === "/login" || pathname === "/signup") {
    if (authed) return <Redirect to="/documents" />;
    return <AuthPage key={pathname} mode={pathname === "/login" ? "login" : "signup"} />;
  }

  if (pathname === "/") return <Redirect to={authed ? "/documents" : "/login"} />;

  const docMatch = matchPath("/documents/:id", pathname);
  const isAdminTeams = pathname === "/admin/teams";
  const isAdminUsers = pathname === "/admin/users";
  const isAdminFiles = pathname === "/admin/files";
  const isAdminPage = isAdminTeams || isAdminUsers || isAdminFiles;
  if (pathname === "/documents" || docMatch || isAdminPage) {
    if (!authed) return <Redirect to="/login" />;
    if (isAdminPage && user?.role !== "admin") return <Redirect to="/documents" />;
    return (
      <MainLayout activeId={docMatch?.id ?? null}>
        {(layout) => {
          if (docMatch) return <DocumentPage docId={docMatch.id} {...layout} />;
          if (isAdminTeams) return <AdminTeamsPage {...layout} />;
          if (isAdminUsers) return <AdminUsersPage {...layout} />;
          if (isAdminFiles) return <AdminFilesPage {...layout} />;
          return <HomePage {...layout} />;
        }}
      </MainLayout>
    );
  }

  return (
    <div className="state-message">
      페이지를 찾을 수 없습니다.
      <div style={{ marginTop: "var(--space-4)" }}>
        <button type="button" className="btn" onClick={() => navigate("/")}>
          처음으로
        </button>
      </div>
    </div>
  );
}
