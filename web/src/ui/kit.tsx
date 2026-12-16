import {
  Dialog,
  ButtonBase,
  Chip,
  DialogContent,
  DialogTitle,
  IconButton,
  Tooltip,
  createTheme,
} from "@mui/material";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { colors, levels } from "../planner/model";
export const theme = createTheme({
  palette: {
    primary: { main: "#5238c8" },
    text: { primary: "#202037", secondary: "#66677d" },
  },
  shape: { borderRadius: 11 },
  typography: {
    fontFamily: '"Manrope Variable", sans-serif',
    button: { fontWeight: 750, textTransform: "none" },
  },
  components: {
    MuiButton: { defaultProps: { disableElevation: true } },
    MuiOutlinedInput: {
      styleOverrides: {
        root: { backgroundColor: "white", fontSize: 15, fontWeight: 650 },
      },
    },
  },
});
export function Tool({
  label,
  act,
  children,
}: {
  label: string;
  act: () => void;
  children: ReactNode;
}) {
  return (
    <Tooltip title={label} disableInteractive placement="left">
      <IconButton aria-label={label} size="small" onClick={act}>
        {children}
      </IconButton>
    </Tooltip>
  );
}
export function Sheet({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog
      open
      onClose={close}
      fullWidth
      maxWidth="xs"
      aria-labelledby="dialog-title"
    >
      <DialogTitle id="dialog-title" className="row">
        <strong>{title}</strong>
        <Tool label="Close" act={close}>
          <X />
        </Tool>
      </DialogTitle>
      <DialogContent>{children}</DialogContent>
    </Dialog>
  );
}
export function Risk({ level }: { level: number }) {
  return (
    <span className="risk">
      <i style={{ background: colors[level] }} />
      {levels[level]}
    </span>
  );
}
export function Guide({ close }: { close: () => void }) {
  return (
    <Sheet close={close} title="How risk works">
      <p>
        Each checkpoint takes the highest rating from sustained wind, rain, snow
        and cargo. The road between checks uses the worse end.
      </p>
      <table>
        <thead>
          <tr>
            <th>Risk</th>
            <th>Wind</th>
            <th>Rain</th>
            <th>Snow</th>
          </tr>
        </thead>
        <tbody>
          {[
            ["<25", "<0.10", "<0.5"],
            ["25–<35", "0.10–<0.25", "0.5–<1"],
            ["35–<45", "0.25–<0.5", "1–<2"],
            ["45–<55", "0.5–1", "2–3"],
            ["≥55", ">1", ">3"],
          ].map((r, i) => (
            <tr key={i}>
              <td>
                <Risk level={i} />
              </td>
              {r.map((v, j) => (
                <td key={j}>{v}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <small>Wind in mph · Rain and snow in inches per hour</small>
      <p>
        Above 40,000 lb, winds of 35 to under 45 mph mean Severe. Above 30,000
        lb, winds of 45 to under 55 mph mean No Travel.
      </p>
      <p>
        Routes with No Travel stretches are excluded. We compare severe miles,
        high-risk miles, average risk weighted by distance, then drive time.
      </p>
      <small>
        Forecasts are estimates. Check road closures and official warnings
        before driving.
      </small>
    </Sheet>
  );
}

export function OptionCard({
  active,
  choose,
  children,
}: {
  active: boolean;
  choose: () => void;
  children: ReactNode;
}) {
  return (
    <ButtonBase
      className="choice"
      aria-pressed={active}
      onClick={choose}
      disableRipple
    >
      {children}
    </ButtonBase>
  );
}
export function Status({ blocked }: { blocked: boolean }) {
  return (
    <Chip
      size="small"
      label={blocked ? "No Travel" : "Recommended"}
      sx={{
        bgcolor: blocked ? "#ffe2e7" : "#d9f6e7",
        color: blocked ? "#9d1832" : "#085a42",
        borderRadius: "7px",
        fontWeight: 800,
      }}
    />
  );
}
export function Metric({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <span className="metric">
      <small>{label}</small>
      <b>{children}</b>
    </span>
  );
}
