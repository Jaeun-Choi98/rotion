import { EmbedTab, FilePanel, useBlockNoteEditor, useDictionary, type FilePanelProps } from "@blocknote/react";
import { useRef, useState, type ChangeEvent } from "react";
import { UploadIcon } from "../icons";
import { schema } from "./schema";

/** 블록 종류별 버튼 문구와 선택 가능한 파일 형식 */
const UPLOAD_TARGET: Record<string, { label: string; accept: string }> = {
  image: { label: "이미지 선택", accept: "image/*" },
  video: { label: "비디오 선택", accept: "video/*" },
  audio: { label: "오디오 선택", accept: "audio/*" },
  file: { label: "파일 선택", accept: "*/*" },
};

/**
 * 업로드 탭. BlockNote 기본 탭은 브라우저 기본 파일 입력("선택된 파일 없음")을 그대로 보여줘서
 * 버튼 + 숨긴 input 으로 대체한다. 업로드 처리 순서는 기본 탭과 같다.
 */
function UploadPanel({ blockId }: FilePanelProps) {
  const editor = useBlockNoteEditor(schema);
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [failed, setFailed] = useState(false);

  const block = editor.getBlock(blockId);
  if (!block) return null;
  const target = UPLOAD_TARGET[block.type] ?? UPLOAD_TARGET.file;

  const handleChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // 같은 파일을 다시 고를 수 있게 비운다
    if (!file || !editor.uploadFile) return;

    setUploading(true);
    setFailed(false);
    try {
      const result = await editor.uploadFile(file, blockId);
      if (!editor.getBlock(blockId)) return;
      if (typeof result === "string") {
        editor.updateBlock(blockId, { props: { name: file.name, url: result } });
      } else {
        editor.updateBlock(blockId, result);
      }
    } catch {
      // 상세 사유는 DocumentPage 의 업로드 처리에서 토스트로 안내한다
      setFailed(true);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="bn-tab-panel rotion-upload-panel">
      <input ref={inputRef} type="file" accept={target.accept} hidden onChange={handleChange} />
      <button
        type="button"
        className="rotion-upload-button"
        disabled={uploading}
        onClick={() => inputRef.current?.click()}
      >
        <UploadIcon size={16} />
        {uploading ? "업로드 중..." : target.label}
      </button>
      {failed && <p className="rotion-upload-error">업로드하지 못했습니다.</p>}
    </div>
  );
}

/** 미디어 블록의 업로드/임베드 창 */
export function RotionFilePanel({ blockId }: FilePanelProps) {
  const editor = useBlockNoteEditor(schema);
  const dict = useDictionary();

  const embedTab = { name: dict.file_panel.embed.title, tabPanel: <EmbedTab blockId={blockId} /> };
  const tabs = editor.uploadFile
    ? [{ name: dict.file_panel.upload.title, tabPanel: <UploadPanel blockId={blockId} /> }, embedTab]
    : [embedTab];

  return <FilePanel blockId={blockId} tabs={tabs} />;
}
