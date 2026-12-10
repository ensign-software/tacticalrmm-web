// Ensign's VDIs: where each one's accounts and company folders live.
// From read-only checks on 10 Dec 2026 (ensign-ops windows/new-user-tool.md): `zBase` is where the customers' Z:
// drives point; the company folders are under it (or, with no path after the host, one share per company).
// Ensign-specific: this module is not meant for upstream.

export interface Vdi {
  key: string;
  label: string;
  // Tactical hostnames
  dc: string;
  folderHost: string;
  zBase: string;
}

export const VDIS: Vdi[] = [
  {
    key: "1",
    label: "VDI 1",
    dc: "WIN-P5H2KQC0KU6",
    folderHost: "RDS-VDI-SH1-VM",
    zBase: "\\\\RDS-VDI-SH1-VM\\UserProfiles\\OrgShares",
  },
  {
    key: "2",
    label: "VDI 2",
    dc: "WIN-NO50OAECMCE",
    folderHost: "RDS-EN-VM-VDI2",
    zBase: "\\\\RDS-EN-VM-VDI2\\UserProfiles\\OrgShares",
  },
  {
    key: "3",
    label: "VDI 3",
    dc: "WIN-INN610LB0EL",
    folderHost: "RDS-VDI-3-VM",
    zBase: "\\\\RDS-VDI-3-VM\\Users\\UserProfiles\\OrgShares",
  },
  {
    key: "4",
    label: "VDI 4",
    dc: "RDS-VDI-4-DC",
    folderHost: "RDS-VDI-4-SH",
    zBase: "\\\\RDS-VDI-4-SH\\Users\\UserProfiles\\OrgShares",
  },
  {
    key: "5",
    label: "VDI 5",
    dc: "RDS-VDI-5-DC",
    folderHost: "RDS-VDI-5-DC",
    zBase: "\\\\RDS-VDI-5-DC",
  },
  {
    key: "6",
    label: "VDI 6",
    dc: "RDS-VDI-6-DC",
    folderHost: "RDS-VDI-6-DC",
    zBase: "\\\\RDS-VDI-6-DC\\UserProfiles\\orgShares",
  },
  {
    key: "kier",
    label: "Kier",
    dc: "RDS-KIER-RG1",
    folderHost: "RDS-KIER-SH1",
    zBase: "\\\\RDS-KIER-SH1\\userprofiles\\OrgShares",
  },
  {
    key: "remoteapp",
    label: "RemoteApp",
    dc: "WIN-H31UVMN2RI9",
    folderHost: "WIN-44AMAVMVH80",
    zBase: "\\\\WIN-44AMAVMVH80",
  },
];
