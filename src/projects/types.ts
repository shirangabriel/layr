export interface ProjectMeta {
  id: string
  name: string
  createdAt: string
  updatedAt: string
}

export interface ActiveProjectState {
  activeId: string
  recents: string[]
}
