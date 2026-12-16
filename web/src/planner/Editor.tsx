import {
  useController,
  type UseFormReturn,
  type RefCallBack,
} from "react-hook-form";
import type { TripFields } from "./tripForm";
import { useState, useEffect } from "react";
import {
  Autocomplete,
  TextField,
  Button,
  ToggleButtonGroup,
  ToggleButton,
  InputAdornment,
  CircularProgress,
} from "@mui/material";
import { ArrowDownUp, ArrowRight } from "lucide-react";
import { DateTime } from "luxon";
import { type Trip, type City, request, matches, localTimes } from "./model";
import { Tool } from "../ui/kit";

import { DateTimePicker } from "@mui/x-date-pickers/DateTimePicker";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { AdapterLuxon } from "@mui/x-date-pickers/AdapterLuxon";
const cache = new Map<string, { cities: City[]; until: number }>();
function CityField({
  label,
  error,
  inputRef,
  blur,
  value,
  set,
}: {
  label: string;
  error?: string;
  inputRef: RefCallBack;
  blur: () => void;
  value: City | null;
  set: (c: City | null) => void;
}) {
  const [query, change] = useState(""),
    [options, list] = useState<City[]>([]),
    [busy, loading] = useState(false),
    [failure, fail] = useState(false);
  useEffect(() => {
    const q = query.trim().toLowerCase();
    list([]);
    fail(false);
    loading(false);
    if (q.length < 2) return;
    const prior = cache.get(q);
    if (prior && prior.until > Date.now()) {
      list(prior.cities);
      return;
    }
    const ctrl = new AbortController();
    loading(true);
    const timer = setTimeout(() => {
      void request("cities?q=" + encodeURIComponent(q), matches, ctrl.signal)
        .then(({ cities }) => {
          if (ctrl.signal.aborted) return;
          if (cache.size >= 80) cache.delete(cache.keys().next().value!);
          cache.set(q, { cities, until: Date.now() + 86400000 });
          list(cities);
        })
        .catch(() => {
          if (!ctrl.signal.aborted) fail(true);
        })
        .finally(() => {
          if (!ctrl.signal.aborted) loading(false);
        });
    }, 320);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [query]);
  return (
    <Autocomplete
      inputValue={value?.label ?? query}
      onBlur={blur}
      options={options}
      filterOptions={(x) => x}
      value={value}
      getOptionLabel={(c) => c.label}
      isOptionEqualToValue={(a, b) => a.label === b.label}
      forcePopupIcon={false}
      autoHighlight
      onChange={(_, c) => {
        set(c);
        change("");
      }}
      onInputChange={(_, q, reason) => {
        if (reason === "reset" && !value) return;
        if (reason === "input" && value && q !== value.label) set(null);
        change(reason === "input" ? q : "");
      }}
      noOptionsText={
        failure
          ? "Search failed. Try again."
          : query.length < 2
            ? "Enter a US city"
            : "No cities found"
      }
      loading={busy}
      loadingText="Finding cities…"
      renderInput={(p) => (
        <TextField
          {...p}
          label={label}
          inputRef={inputRef}
          error={!!error}
          helperText={error}
          required
          slotProps={{
            ...p.slotProps,
            input: {
              ...p.slotProps.input,
              endAdornment: (
                <>
                  {busy && <CircularProgress size={16} />}
                  {p.slotProps.input.endAdornment}
                </>
              ),
            },
          }}
        />
      )}
    />
  );
}
export function Editor({
  form,
  loading,
  submit,
  clearError,
}: {
  form: UseFormReturn<TripFields, unknown, Trip>;
  loading: boolean;
  submit: (trip: Trip) => void;
  clearError: () => void;
}) {
  const {
    control,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitted },
  } = form;
  const { field: origin } = useController({ control, name: "from" });
  const { field: destination } = useController({ control, name: "to" });
  const { field: date } = useController({ control, name: "departure" });
  const { field: weight } = useController({ control, name: "pounds" });
  const { field: interval } = useController({ control, name: "spacing" });
  const { field: occurrence } = useController({ control, name: "offset" });
  const from = origin.value,
    to = destination.value;
  const zone = from?.zone ?? "America/Chicago";
  const [open, setOpen] = useState(false);
  const [departure, setDeparture] = useState<DateTime | null>(null);
  const times = localTimes(date.value, zone);
  function setFrom(city: City | null) {
    clearError();
    origin.onChange(city);
    setValue("offset", 0);
    if (isSubmitted || errors.to || errors.departure)
      void form.trigger(["to", "departure"]);
  }
  function setTo(city: City | null) {
    clearError();
    destination.onChange(city);
  }
  return (
    <form
      className="editor"
      noValidate
      onChange={clearError}
      onSubmit={handleSubmit((trip) => {
        if (!loading) submit(trip);
      }, clearError)}
    >
      <div className="intro">
        <h1>Plan a trip</h1>
        <p>Compare routes by weather and drive time.</p>
      </div>
      <div className="cities">
        <CityField
          label="From"
          inputRef={origin.ref}
          blur={origin.onBlur}
          error={errors.from?.message}
          value={from}
          set={setFrom}
        />
        <div className="swap">
          <Tool
            label="Swap cities"
            act={() => {
              setTo(from);
              setFrom(to);
            }}
          >
            <ArrowDownUp size={17} />
          </Tool>
        </div>
        <CityField
          label="To"
          inputRef={destination.ref}
          blur={destination.onBlur}
          error={errors.to?.message}
          value={to}
          set={setTo}
        />
      </div>
      <div>
        <LocalizationProvider dateAdapter={AdapterLuxon}>
          <DateTimePicker
            label="Departure"
            disabled={!from || loading}
            timezone={zone}
            open={open}
            onOpen={() => setOpen(true)}
            onClose={() => {
              setOpen(false);
              date.onBlur();
            }}
            value={departure?.setZone(zone, { keepLocalTime: true }) ?? null}
            onChange={(value) => {
              setDeparture(value);
              occurrence.onChange(0);
              date.onChange(
                value?.isValid
                  ? value.toFormat("yyyy-MM-dd'T'HH:mm")
                  : value
                    ? "invalid"
                    : "",
              );
              clearError();
            }}
            minDateTime={DateTime.now().setZone(zone).startOf("minute")}
            maxDateTime={DateTime.now().setZone(zone).plus({ hours: 168 })}
            slotProps={{
              openPickerButton: { sx: { display: "none" } },
              textField: {
                fullWidth: true,
                inputRef: date.ref,
                error: !!errors.departure,
                helperText: errors.departure?.message,
                onBlur: () => {
                  if (!open) date.onBlur();
                },
                required: true,
                onClick: () => {
                  if (from && !loading) setOpen(true);
                },
                onKeyDown: (e) => {
                  if (e.key === "ArrowDown" && e.altKey) setOpen(true);
                },
              },
              actionBar: { actions: ["cancel", "accept"] },
            }}
          />
        </LocalizationProvider>
        {times.length === 2 ? (
          <ToggleButtonGroup
            exclusive
            size="small"
            value={occurrence.value}
            onChange={(_, v: number | null) =>
              v !== null && occurrence.onChange(v)
            }
          >
            {times.map((t, i) => (
              <ToggleButton value={i} key={t.iso}>
                {t.label}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        ) : (
          !errors.departure && (
            <small>
              {!from
                ? "Choose your starting city first"
                : times.length
                  ? "Origin time · " + times[0].label
                  : departure
                    ? "Choose a valid departure"
                    : "Use local time at the starting city"}
            </small>
          )
        )}
      </div>
      <TextField
        label="Cargo weight"
        type="number"
        required
        value={weight.value}
        name={weight.name}
        inputRef={weight.ref}
        onBlur={weight.onBlur}
        onChange={weight.onChange}
        error={!!errors.pounds}
        helperText={errors.pounds?.message}
        slotProps={{
          htmlInput: { min: 1, max: 45000 },
          input: {
            endAdornment: <InputAdornment position="end">lb</InputAdornment>,
          },
        }}
      />
      <div>
        <strong className="caption">Weather checks every</strong>
        <ToggleButtonGroup
          fullWidth
          color="primary"
          exclusive
          value={interval.value}
          onChange={(_, v: number | null) => v && interval.onChange(v)}
        >
          {[10, 25, 50].map((n) => (
            <ToggleButton value={n} key={n}>
              {n} mi
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
        {errors.spacing && <small role="alert">{errors.spacing.message}</small>}
      </div>
      <Button
        type="submit"
        fullWidth
        variant="contained"
        size="large"
        loading={loading}
        disabled={loading}
        endIcon={<ArrowRight />}
      >
        Compare routes
      </Button>
    </form>
  );
}
