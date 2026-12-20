"use client";

import { useState } from "react";
import { Badge, Button, FormSummaryAlert, Input, Select } from "@/components/ui";
import { createClientUuid, validateRoomEntity, validateTimeSlotEntity } from "@/lib/manual-entry";
import type { DayOfWeek, RoomResource, TimeSlot } from "@/types";

interface RoomsEditorProps {
  rooms: readonly RoomResource[];
  onChange: (nextRooms: RoomResource[]) => void;
}

export function SharedRoomsEditor({ rooms, onChange }: RoomsEditorProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [capacity, setCapacity] = useState("60");
  const [capabilities, setCapabilities] = useState("projector");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | undefined>(undefined);

  function resetForm() {
    setEditingId(null);
    setCode("");
    setName("");
    setCapacity("60");
    setCapabilities("projector");
    setFieldErrors({});
    setFormError(undefined);
  }

  function handleSubmit() {
    const parsedCap = Number(capacity);
    const candidate: RoomResource = {
      id: editingId ?? createClientUuid(),
      code: code.trim(),
      name: name.trim(),
      capacity: Number.isFinite(parsedCap) ? parsedCap : 0,
      capabilities: capabilities
        .split(",")
        .map((c) => c.trim())
        .filter(Boolean),
    };

    const result = validateRoomEntity(candidate);
    if (!result.ok || !result.data) {
      setFieldErrors(result.fieldErrors);
      setFormError(result.formError);
      return;
    }

    if (editingId) {
      onChange(rooms.map((item) => (item.id === editingId ? result.data! : item)));
    } else {
      onChange([...rooms, result.data]);
    }
    resetForm();
  }

  function startEdit(room: RoomResource) {
    setEditingId(room.id);
    setCode(room.code);
    setName(room.name);
    setCapacity(String(room.capacity));
    setCapabilities(room.capabilities.join(", "));
    setFieldErrors({});
    setFormError(undefined);
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Input
          label="Room Code"
          placeholder="LH-101"
          value={code}
          error={fieldErrors.code}
          onChange={(e) => setCode(e.target.value)}
        />
        <Input
          label="Room Name"
          placeholder="Lecture Hall 101"
          value={name}
          error={fieldErrors.name}
          onChange={(e) => setName(e.target.value)}
        />
        <Input
          label="Capacity"
          type="number"
          min={1}
          value={capacity}
          error={fieldErrors.capacity}
          onChange={(e) => setCapacity(e.target.value)}
        />
        <Input
          label="Capabilities (comma-sep)"
          placeholder="projector, audio"
          value={capabilities}
          error={fieldErrors.capabilities}
          onChange={(e) => setCapabilities(e.target.value)}
        />
      </div>

      {formError ? <FormSummaryAlert formError={formError} /> : null}

      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" onClick={handleSubmit}>
          {editingId ? "Update Room" : "Add Room"}
        </Button>
        {editingId ? (
          <Button type="button" variant="secondary" size="sm" onClick={resetForm}>
            Cancel Edit
          </Button>
        ) : null}
      </div>

      {rooms.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border-strong bg-surface-muted/50 px-3 py-2.5 text-xs text-ink-secondary">
          No rooms added yet. Add at least 1 room.
        </p>
      ) : (
        <ul className="space-y-2">
          {rooms.map((room) => (
            <li
              key={room.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-subtle bg-canvas px-3 py-2 text-xs"
            >
              <div>
                <span className="font-semibold text-ink">
                  {room.code} — {room.name}
                </span>
                <span className="ml-2 text-ink-secondary">Cap: {room.capacity}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <Badge variant="neutral">{room.capabilities.length} caps</Badge>
                <Button type="button" variant="ghost" size="sm" onClick={() => startEdit(room)}>
                  Edit
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => onChange(rooms.filter((item) => item.id !== room.id))}
                >
                  Remove
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

interface TimeSlotsEditorProps {
  timeSlots: readonly TimeSlot[];
  onChange: (nextSlots: TimeSlot[]) => void;
}

const DAY_OPTIONS: readonly { value: DayOfWeek; label: string }[] = [
  { value: "MON", label: "Monday" },
  { value: "TUE", label: "Tuesday" },
  { value: "WED", label: "Wednesday" },
  { value: "THU", label: "Thursday" },
  { value: "FRI", label: "Friday" },
  { value: "SAT", label: "Saturday" },
  { value: "SUN", label: "Sunday" },
];

export function SharedTimeSlotsEditor({ timeSlots, onChange }: TimeSlotsEditorProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [day, setDay] = useState<DayOfWeek>("MON");
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("10:00");
  const [label, setLabel] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | undefined>(undefined);

  function resetForm() {
    setEditingId(null);
    setCode("");
    setDay("MON");
    setStartTime("09:00");
    setEndTime("10:00");
    setLabel("");
    setFieldErrors({});
    setFormError(undefined);
  }

  function handleSubmit() {
    const candidate: TimeSlot = {
      id: editingId ?? createClientUuid(),
      code: code.trim(),
      day,
      startTime: startTime.trim(),
      endTime: endTime.trim(),
      label: label.trim() || `${day} ${startTime.trim()}–${endTime.trim()}`,
    };

    const result = validateTimeSlotEntity(candidate);
    if (!result.ok || !result.data) {
      setFieldErrors(result.fieldErrors);
      setFormError(result.formError);
      return;
    }

    if (editingId) {
      onChange(timeSlots.map((item) => (item.id === editingId ? result.data! : item)));
    } else {
      onChange([...timeSlots, result.data]);
    }
    resetForm();
  }

  function startEdit(slot: TimeSlot) {
    setEditingId(slot.id);
    setCode(slot.code);
    setDay(slot.day);
    setStartTime(slot.startTime);
    setEndTime(slot.endTime);
    setLabel(slot.label);
    setFieldErrors({});
    setFormError(undefined);
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Input
          label="Slot Code"
          placeholder="MON-09"
          value={code}
          error={fieldErrors.code}
          onChange={(e) => setCode(e.target.value)}
        />
        <Select
          label="Day"
          value={day}
          options={[...DAY_OPTIONS]}
          onChange={(e) => setDay(e.target.value as DayOfWeek)}
        />
        <Input
          label="Start (HH:MM)"
          placeholder="09:00"
          value={startTime}
          error={fieldErrors.startTime}
          onChange={(e) => setStartTime(e.target.value)}
        />
        <Input
          label="End (HH:MM)"
          placeholder="10:00"
          value={endTime}
          error={fieldErrors.endTime}
          onChange={(e) => setEndTime(e.target.value)}
        />
        <Input
          label="Display Label"
          placeholder="Mon Morning"
          value={label}
          error={fieldErrors.label}
          onChange={(e) => setLabel(e.target.value)}
        />
      </div>

      {formError ? <FormSummaryAlert formError={formError} /> : null}

      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" onClick={handleSubmit}>
          {editingId ? "Update Time Slot" : "Add Time Slot"}
        </Button>
        {editingId ? (
          <Button type="button" variant="secondary" size="sm" onClick={resetForm}>
            Cancel Edit
          </Button>
        ) : null}
      </div>

      {timeSlots.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border-strong bg-surface-muted/50 px-3 py-2.5 text-xs text-ink-secondary">
          No time slots added yet. Add at least 1 time slot.
        </p>
      ) : (
        <ul className="space-y-2">
          {timeSlots.map((slot) => (
            <li
              key={slot.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-subtle bg-canvas px-3 py-2 text-xs"
            >
              <div>
                <span className="font-semibold text-ink">{slot.code}</span>
                <span className="ml-2 text-ink-secondary">
                  {slot.day} {slot.startTime}–{slot.endTime} ({slot.label})
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <Button type="button" variant="ghost" size="sm" onClick={() => startEdit(slot)}>
                  Edit
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => onChange(timeSlots.filter((item) => item.id !== slot.id))}
                >
                  Remove
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
