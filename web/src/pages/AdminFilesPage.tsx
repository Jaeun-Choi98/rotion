import { useEffect, useState } from "react";
import { errorMessage, isAbortError } from "../api/client";
import { cleanupUploads, listUnusedUploads } from "../api/workspaces";
import { MenuIcon } from "../components/icons";
import { ConfirmModal } from "../components/Modal";
import { useToast } from "../hooks/useToast";
import type { UnusedUploadReport } from "../types/document";
import { displayTitle, formatBytes, formatDateTime } from "../utils/format";
import styles from "./AdminUsersPage.module.css";
import own from "./AdminFilesPage.module.css";

interface AdminFilesPageProps {
  sidebarCollapsed: boolean;
  openSidebar: () => void;
}

/** 관리자 전용: 어느 페이지에서도 쓰지 않는 첨부 파일 조회/정리 */
export function AdminFilesPage({ sidebarCollapsed, openSidebar }: AdminFilesPageProps) {
  const { showToast } = useToast();
  const [report, setReport] = useState<UnusedUploadReport | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    const ctrl = new AbortController();
    setReport(null);
    setError("");
    listUnusedUploads(ctrl.signal)
      .then(setReport)
      .catch((err) => {
        if (!isAbortError(err)) setError(errorMessage(err));
      });
    return () => ctrl.abort();
  }, [attempt]);

  const handleCleanup = async (r: UnusedUploadReport) => {
    const result = await cleanupUploads(r.items.map((i) => i.id));
    showToast(`${result.deletedCount.toLocaleString()}개 파일(${formatBytes(result.deletedSize)})을 정리했습니다.`);
    setAttempt((n) => n + 1);
  };

  let body;
  if (error) {
    body = (
      <div className={`${styles.message} ${styles.error}`} role="alert">
        {error}{" "}
        <button type="button" className="btn" onClick={() => setAttempt((n) => n + 1)}>
          다시 시도
        </button>
      </div>
    );
  } else if (!report) {
    body = <div className={styles.message}>불러오는 중...</div>;
  } else if (report.items.length === 0) {
    body = <div className={styles.message}>정리할 파일이 없습니다</div>;
  } else {
    body = (
      <table className={styles.table}>
        <thead>
          <tr>
            <th className={own.colName}>파일</th>
            <th className={own.colDoc}>업로드한 페이지</th>
            <th className={own.colSize}>크기</th>
            <th className={own.colDate}>업로드 일시</th>
          </tr>
        </thead>
        <tbody>
          {report.items.map((f) => {
            const docLabel = f.documentExists ? displayTitle(f.documentTitle) : "삭제된 페이지";
            return (
              <tr key={f.id}>
                <td className="truncate" title={f.name}>
                  {f.name}
                </td>
                <td className="truncate" title={`${docLabel} · ${f.workspaceName}`}>
                  {docLabel}
                  {f.workspaceName && <span className={`${own.sub} muted truncate`}>{f.workspaceName}</span>}
                </td>
                <td className={`${own.num} muted`}>{formatBytes(f.size)}</td>
                <td className="muted">{formatDateTime(f.createdAt)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.topbar}>
        {sidebarCollapsed && (
          <button type="button" className="icon-btn" aria-label="사이드바 열기" onClick={openSidebar}>
            <MenuIcon />
          </button>
        )}
        <h1 className={styles.heading}>첨부 파일 정리</h1>
        <button type="button" className="btn" onClick={() => setAttempt((n) => n + 1)} disabled={!report && !error}>
          조회
        </button>
      </div>

      {report && (
        <div className={own.summary}>
          <p className={own.summaryText}>
            어느 페이지에서도 쓰지 않는 첨부 파일{" "}
            <strong>
              {report.totalCount.toLocaleString()}개 ({formatBytes(report.totalSize)})
            </strong>
            <br />
            업로드하거나 페이지를 수정한 지 {report.graceHours.toLocaleString()}시간이 지난 파일만 표시합니다.
          </p>
          <button
            type="button"
            className="btn btn-danger"
            disabled={report.items.length === 0}
            onClick={() => setConfirming(true)}
          >
            정리
          </button>
        </div>
      )}
      {body}

      {confirming && report && (
        <ConfirmModal
          title="첨부 파일 정리"
          message={`미사용 첨부 파일 ${report.totalCount.toLocaleString()}개(${formatBytes(report.totalSize)})를 서버에서 영구 삭제합니다. 삭제 후에는 되돌릴 수 없습니다.`}
          confirmLabel="정리"
          danger
          onConfirm={() => handleCleanup(report)}
          onClose={() => setConfirming(false)}
        />
      )}
    </div>
  );
}
