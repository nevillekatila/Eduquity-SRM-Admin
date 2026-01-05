if(sessionStorage.getItem("AccessKey") === null || sessionStorage.getItem("Username") === null){
    location.href = "/";
}
else{
    var AssessmentConfig;
        $.ajax(
            {
                url: 'assessment-config.json',
                type: "GET",
                dataType: "json",
                async: false,
                success: function (configAssessment) {
                    AssessmentConfig = configAssessment;
                }
            });
    $.ajax(
        {
            url: AssessmentConfig.CheckIfAccessKeyIsValid,
            type: "POST",
            async: false,
            data: {
                Username: sessionStorage.getItem("Username"),
                AccessKey: sessionStorage.getItem("AccessKey")
            },
            success: function (resp) {
                console.log(JSON.stringify(resp));
                try{
                    if(resp.IsSuccessFul !== true)
                    {
                        location.href = "/";
                    }
                }
                catch(e){
                    location.href = "/";
                }
            },
            error: function (data) {
                console.log('Oops, something went wrong in CheckIfAccessKeyIsValid.ashx!');
            }
        });
}