/** PD530 KR tree node from Config */
export interface PD530KRNode {
  kr1: string; kr2: string; kr3: string; kr4: string;
  kr5: string; kr6: string; kr7: string; kr8: string;
  krName: string;
  hr1: string; hr2: string; hr3: string;
  krCodeFull: string;
  filterFull: string;
}

export interface ConfigData {
  pd530KRTree: PD530KRNode[];
  leValues: string[];
  cdtValues: string[];
}

export const LE_ORDER = [
  'VGOH','VVOT','VVOS','VVOV','VVOH',
  'BGO1','BGO2','SGO1','SGO2',
  'HGO1','HGO2','CGO1','UGO2','MGO','LEO'
];

export const LE1_MAP: Record<string, string> = {
  VGOH:'V', VVOT:'V', VVOS:'V', VVOV:'V', VVOH:'V',
  BGO1:'B', BGO2:'B', SGO1:'S', SGO2:'S',
  HGO1:'H', HGO2:'H', CGO1:'C', UGO2:'U', MGO:'M', LEO:'Others'
};

export const CDT_ORDER = ['TER','VIS','SMI','AST','SAP','HQ1','HQ2','MGM'];
