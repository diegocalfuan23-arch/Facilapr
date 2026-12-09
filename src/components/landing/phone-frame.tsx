import type { ReactNode } from "react";

/** Marco de iPhone 14 Pro (devices.css). El contenido va dentro de la pantalla. */
export function PhoneFrame({ screenClassName, children }: { screenClassName?: string; children: ReactNode }) {
  return (
    <div className="device device-iphone-14-pro">
      <div className="device-frame">
        <div className={`device-screen isolate ${screenClassName ?? ""}`}>{children}</div>
      </div>
      <div className="device-stripe" />
      <div className="device-header" />
      <div className="device-sensors" />
      <div className="device-btns" />
      <div className="device-power" />
      <div className="device-home" />
    </div>
  );
}
