import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { AlgorithmPlayer } from "./AlgorithmPlayer";
import { TrainingLab, BoostingLab } from "./TrainingLab";

it("updates the selected sample and displays the Newton increment with its sign", () => {
  render(<TrainingLab update={{
    samples:[{index:0,x:[1,0],y:1,logit:0,pd:.5,loss:.6931},{index:1,x:[0,1],y:0,logit:0,pd:.5,loss:.6931}],
    beta:[0,0,0],gradient:[0,-.5,.5],hessian:[[1,0,0],[0,1,0],[0,0,1]],delta:[0,-.5,.5]
  }} names={["x1","x2"]} n={2} iteration={0} last={false} real={false} losses={[.69,.41]}/>);
  expect(screen.getByText("−0.5000",{selector:"b"})).toBeTruthy();
  fireEvent.click(screen.getByRole("button",{name:/Mẫu 2/}));
  expect(screen.getByText("+0.5000",{selector:"b"})).toBeTruthy();
});
it("seeks to a specific tree on a long timeline and shows the change in raw margin", () => {
  const steps=Array.from({length:17},(_,i)=>({title:"Tree "+(i+1),explanation:"",why:"",formula_latex:"",step_index:i,
    intermediates:{},table:[{row:0,y_true:1,margin:i*.02,tree_delta:i?0.02:null,pred_pd:0.5,residual_y_minus_p:.5}],
    chart_data:{},code_file:"",highlight_lines:[]}));
  render(<AlgorithmPlayer trace={{algorithm:"gbdt",data_source:"toy_demo",steps,summary:{}}}
    renderVisual={(s,i)=> <BoostingLab rows={s.table} iteration={i} />}/>);
  fireEvent.change(screen.getByRole("slider",{name:"Chọn bước thuật toán"}),{target:{value:16}});
  expect(screen.getByText("Tree 17")).toBeTruthy();
  expect(screen.getByText("+0.0200")).toBeTruthy();
  expect(screen.getByText(/01 · Công thức Toán học Cốt lõi: XGBoost & LightGBM/)).toBeTruthy();
  expect(screen.getByText(/XGBoost \(cấu hình trong repo\)/)).toBeTruthy();
  expect(screen.getByText(/LightGBM \(cấu hình trong repo\)/)).toBeTruthy();
});
