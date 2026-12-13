export type LoadedRoom = {
  id: string
  code: string
  dataset_version: string
  state_version: number
  deadline: string | null
  snapshot: Record<string, unknown>
  authority: Record<string, unknown>
}

export class RoomStorage {
  constructor(
    private readonly url: string,
    private readonly serviceKey: string,
  ) {}

  private async rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
    const response = await fetch(`${this.url}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: {
        apikey: this.serviceKey,
        authorization: `Bearer ${this.serviceKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(args),
    })
    if (!response.ok) {
      const detail = await response.text()
      const error = new Error(`Storage RPC ${name} failed (${response.status}): ${detail}`)
      Object.assign(error, { status: response.status, detail })
      throw error
    }
    return await response.json() as T
  }

  load(code: string, userId: string): Promise<LoadedRoom> {
    return this.rpc("load_room", { p_code: code, p_user_id: userId })
  }

  create(input: {
    code: string
    userId: string
    memberKind: "player" | "spectator"
    datasetVersion: string
    snapshot: Record<string, unknown>
    state: Record<string, unknown>
  }): Promise<{ id: string; code: string; state_version: number }> {
    return this.rpc("create_room", {
      p_code: input.code,
      p_user_id: input.userId,
      p_member_kind: input.memberKind,
      p_dataset_version: input.datasetVersion,
      p_snapshot: input.snapshot,
      p_state: input.state,
    })
  }

  lookupForJoin(code: string): Promise<LoadedRoom> {
    return this.rpc("lookup_room_for_join", { p_code: code })
  }

  join(input: {
    code: string
    userId: string
    expectedStateVersion: number
    memberKind?: "player" | "spectator"
  }): Promise<LoadedRoom & { member_kind: string; reconnected: boolean }> {
    return this.rpc("join_room", {
      p_code: input.code,
      p_user_id: input.userId,
      p_expected_state_version: input.expectedStateVersion,
      p_member_kind: input.memberKind ?? "player",
    })
  }

  joinWithState(input: {
    code: string
    userId: string
    expectedStateVersion: number
    commandId: string
    state: Record<string, unknown>
    snapshot: Record<string, unknown>
    events: Array<{ kind: string; payload: Record<string, unknown> }>
    members: Array<{ user_id: string; member_kind: "player" | "spectator"; active: boolean }>
    result: Record<string, unknown>
  }): Promise<Record<string, unknown>> {
    return this.rpc("join_room_state", {
      p_code: input.code,
      p_user_id: input.userId,
      p_expected_state_version: input.expectedStateVersion,
      p_command_id: input.commandId,
      p_state: input.state,
      p_snapshot: input.snapshot,
      p_events: input.events,
      p_members: input.members,
      p_result: input.result,
    })
  }

  listUserRooms(userId: string): Promise<Array<Record<string, unknown>>> {
    return this.rpc("list_user_rooms", { p_user_id: userId })
  }

  loadForJoin(code: string): Promise<LoadedRoom> {
    return this.rpc("lookup_room_for_join", { p_code: code })
  }

  commit(input: {
    roomId: string
    userId: string
    expectedStateVersion: number
    commandId: string
    state: Record<string, unknown>
    snapshot: Record<string, unknown>
    events: Array<{ kind: string; payload: Record<string, unknown> }>
    members: Array<{ user_id: string; member_kind: "player" | "spectator"; active: boolean }>
    result: Record<string, unknown>
  }): Promise<Record<string, unknown>> {
    return this.rpc("commit_room", {
      p_room_id: input.roomId,
      p_user_id: input.userId,
      p_expected_state_version: input.expectedStateVersion,
      p_command_id: input.commandId,
      p_state: input.state,
      p_snapshot: input.snapshot,
      p_events: input.events,
      p_members: input.members,
      p_result: input.result,
    })
  }
}

export function isVersionConflict(error: unknown): boolean {
  if (!error || typeof error !== "object") return false
  const candidate = error as { status?: number; detail?: string }
  return candidate.status === 409 || candidate.status === 500
    && candidate.detail?.includes("state_version_conflict") === true
}
