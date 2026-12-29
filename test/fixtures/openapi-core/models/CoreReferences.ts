// This file is auto-generated, don't edit it
import * as $dara from '@darabonba/typescript';
import * as $OpenApi from '@alicloud/openapi-core';


export class CoreReferences extends $dara.Model {
  config: $OpenApi.$OpenApiUtil.Config;
  request: $OpenApi.$OpenApiUtil.OpenApiRequest;
  params: $OpenApi.$OpenApiUtil.Params;
  static names(): { [key: string]: string } {
    return {
      config: 'config',
      request: 'request',
      params: 'params',
    };
  }

  static types(): { [key: string]: any } {
    return {
      config: $OpenApi.$OpenApiUtil.Config,
      request: $OpenApi.$OpenApiUtil.OpenApiRequest,
      params: $OpenApi.$OpenApiUtil.Params,
    };
  }

  validate() {
    if(this.config && typeof (this.config as any).validate === 'function') {
      (this.config as any).validate();
    }
    $dara.Model.validateRequired("config", this.config);
    if(this.request && typeof (this.request as any).validate === 'function') {
      (this.request as any).validate();
    }
    $dara.Model.validateRequired("request", this.request);
    if(this.params && typeof (this.params as any).validate === 'function') {
      (this.params as any).validate();
    }
    $dara.Model.validateRequired("params", this.params);
    super.validate();
  }

  constructor(map?: { [key: string]: any }) {
    super(map);
  }
}

