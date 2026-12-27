import {GroceryScanner} from './GroceryScanner';
import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Barcode, Camera, Keyboard, X } from 'lucide-react';

interface LiveBarcodeScannerModalProps {
  open: boolean;
  onClose: () => void;
  onDetected: (barcode: string) => void;
}

interface BarcodeDetectorLike {
  detect(source: HTMLVideoElement): Promise<Array<{ rawValue?: string }>>;
}

declare global {
  interface Window {
    BarcodeDetector?: new (options?: { formats?: string[] }) => BarcodeDetectorLike;
  }
}

export const LiveBarcodeScannerModal: React.FC<LiveBarcodeScannerModalProps> = ({
  open,
  onClose,
  onDetected,
}) => {
  const [manualCode, setManualCode] = useState('');
  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = manualCode.replace(/[^0-9]/g, '');

    onDetected(cleaned);
    setManualCode('');
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          role="dialog"
          aria-modal="true"
          aria-label="Live camera barcode scanner"
          className="fixed inset-0 z-[75] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#111827]">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Barcode className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                <h2 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                  Live Barcode Scanner
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close barcode scanner"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {open && <GroceryScanner onRead={code=>{onDetected(code);onClose()}} onClose={onClose}/>}
              <form onSubmit={handleManualSubmit} className="space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                <label
                  htmlFor="scanner-manual-code"
                  className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  <Keyboard className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                  <span>Or enter barcode digits manually (EAN / UPC)</span>
                </label>
                <div className="flex gap-2">
                  <input
                    id="scanner-manual-code"
                    type="text"
                    inputMode="numeric"
                    value={manualCode}
                    onChange={(e) => setManualCode(e.target.value)}
                    placeholder="EAN or UPC digits"
                    className="min-w-0 min-h-[44px] flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 font-mono-num text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                  <button
                    type="submit"
                    className="min-h-[44px] rounded-xl bg-blue-600 px-4 text-xs font-bold text-white hover:bg-blue-700"
                  >
                    Look Up
                  </button>
                </div>
              </form>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
