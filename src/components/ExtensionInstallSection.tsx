import React, { useEffect, useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';

interface ExtensionInstallSectionProps {
  isDownloading: boolean;
  onDownloadZip: (liteOnly?: boolean) => void;
}

const INSPECTABLE_FILES = [
  { id: 'manifest.json', label: 'manifest.json' },
  { id: 'content.js', label: 'content.js' },
  { id: 'offscreen.js', label: 'offscreen.js' },
  { id: 'background.js', label: 'background.js' },
  { id: 'popup.js', label: 'popup.js' },
];

export const ExtensionInstallSection: React.FC<ExtensionInstallSectionProps> = ({
  isDownloading,
  onDownloadZip,
}) => {
  const [selectedFile, setSelectedFile] = useState('manifest.json');
  const [fileContent, setFileContent] = useState('Yükleniyor...');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(`/extension/${selectedFile}`)
      .then((r) => r.text())
      .then((txt) => {
        if (active) setFileContent(txt);
      })
      .catch(() => {
        if (active) setFileContent('Dosya içeriği okunamadı.');
      });
    return () => {
      active = false;
    };
  }, [selectedFile]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(fileContent);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unsupported
    }
  };

  return (
    <div className="flex flex-col gap-16">
      {/* Install Steps */}
      <section id="kurulum-rehberi" className="scroll-mt-24">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
          <div>
            <h2 className="font-display text-2xl font-bold text-white tracking-tight">
              Chrome Uzantısı Olarak Yükleme
            </h2>
            <p className="text-sm text-slate-400 mt-1">
              Tam Güç Stockfish 19 NNUE (~3700 Elo) uzantının içine gömülüdür; harici sunucu gerekmez.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onDownloadZip(true)}
              disabled={isDownloading}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Hafif Lite Sürüm (2 MB)</span>
            </button>
            <button
              type="button"
              onClick={() => onDownloadZip(false)}
              disabled={isDownloading}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>{isDownloading ? 'Paket Hazırlanıyor...' : 'Tam Güç İndir (.zip)'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="p-5 bg-slate-900/70 border border-slate-800 rounded-xl">
            <div className="font-mono text-xs font-bold text-emerald-400 mb-2">01. İndir ve Çıkar</div>
            <h3 className="font-display text-base font-semibold text-white mb-1.5">
              ZIP Paketini Klasöre Açın
            </h3>
            <p className="text-sm text-slate-400 leading-relaxed">
              İndirdiğiniz <span className="font-mono text-slate-200">HamlePusula-Chrome-Uzantisi.zip</span> arşivini bilgisayarınızda kalıcı bir klasöre çıkarın.
            </p>
          </div>

          <div className="p-5 bg-slate-900/70 border border-slate-800 rounded-xl">
            <div className="font-mono text-xs font-bold text-emerald-400 mb-2">02. Geliştirici Modu</div>
            <h3 className="font-display text-base font-semibold text-white mb-1.5">
              chrome://extensions Açın
            </h3>
            <p className="text-sm text-slate-400 leading-relaxed">
              Chrome adres çubuğuna <span className="font-mono text-slate-200">chrome://extensions</span> yazın ve sağ üst köşedeki <strong>Geliştirici modu</strong> anahtarını açın.
            </p>
          </div>

          <div className="p-5 bg-slate-900/70 border border-slate-800 rounded-xl">
            <div className="font-mono text-xs font-bold text-emerald-400 mb-2">03. Paketten Yükle</div>
            <h3 className="font-display text-base font-semibold text-white mb-1.5">
              Klasörü Seçip Sabitleyin
            </h3>
            <p className="text-sm text-slate-400 leading-relaxed">
              <strong>Paketten çıkarılmış öğe yükle</strong> butonuna basıp klasörü seçin. Chess.com veya Lichess açtığınızda tahta otomatik algılanır.
            </p>
          </div>
        </div>
      </section>

      {/* Extension Source Files Inspector */}
      <section id="uzanti-dosyalari" className="scroll-mt-24">
        <div className="mb-4">
          <h2 className="font-display text-2xl font-bold text-white tracking-tight">
            Uzantı Kaynak Dosyaları
          </h2>
          <p className="text-sm text-slate-400 mt-1">
            İndirilen paketteki Manifest V3 dosyaları, ekran tahta okuyucusu ve Stockfish 19 Worker kodu.
          </p>
        </div>

        <div className="bg-slate-900/80 border border-slate-800 rounded-xl overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 border-b border-slate-800 bg-slate-900">
            <div className="flex flex-wrap items-center gap-1">
              {INSPECTABLE_FILES.map((file) => (
                <button
                  key={file.id}
                  type="button"
                  onClick={() => setSelectedFile(file.id)}
                  className={`px-3 py-1.5 font-mono text-xs rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedFile === file.id
                      ? 'bg-slate-800 text-emerald-400 font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {file.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:text-white bg-slate-800 border border-slate-700 rounded-md transition-colors cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Kopyalandı' : 'Kopyala'}</span>
            </button>
          </div>

          <pre className="p-4 text-xs font-mono text-slate-300 overflow-x-auto max-h-[380px] leading-relaxed">
            <code>{fileContent}</code>
          </pre>
        </div>
      </section>
    </div>
  );
};
